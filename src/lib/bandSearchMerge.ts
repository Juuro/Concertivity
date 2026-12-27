import { unstable_cache } from "next/cache"
import * as Sentry from "@sentry/nextjs"
import { searchBands, type TransformedBand } from "@/lib/bands"
import { isFeatureEnabled, FEATURE_FLAGS } from "@/utils/featureFlags"
import { searchMusicBrainzArtists } from "@/utils/musicbrainz"
import type {
  BandSearchResponse,
  BandSearchResultItem,
} from "@/types/bandSearch"
import { normalizeBandSearchKey } from "@/utils/bandSearchNormalize"

/** Thrown inside cached callbacks so `unstable_cache` never stores a failed lookup. */
class ExternalSourceUnavailableError extends Error {
  constructor(source: string) {
    super(`External band suggestions unavailable: ${source}`)
    this.name = "ExternalSourceUnavailableError"
  }
}

// A failure throws (and is not stored), a genuine
// zero-hit resolves to [] (and is stored). Shared, non-user data: key is query + cap.
const fetchMusicBrainzSuggestionsCached = unstable_cache(
  async (normalizedQuery: string, cap: number) => {
    const result = await searchMusicBrainzArtists(normalizedQuery, cap)
    if (!result.ok) throw new ExternalSourceUnavailableError("musicbrainz")
    return result.items
  },
  ["band-search-mb-suggestions"],
  { revalidate: 120 }
)

async function loadExternalSuggestions(
  normalizedQuery: string,
  cap: number
): Promise<{ items: { mbid: string; name: string }[]; failed: boolean }> {
  const source = "musicbrainz"
  try {
    const items = await fetchMusicBrainzSuggestionsCached(normalizedQuery, cap)
    return { items, failed: false }
  } catch (error) {
    if (error instanceof ExternalSourceUnavailableError) {
      // Adapter already logged the cause; record the outcome only (no query text).
      console.warn(`Band suggestions: ${source} unavailable`)
    } else {
      Sentry.captureException(error, { tags: { area: "band-suggest", source } })
      console.error(`Band suggestions: ${source} failed unexpectedly`)
    }
    return { items: [], failed: true }
  }
}

export function mergeBandSearchResults(
  dbBands: Omit<TransformedBand, "concert">[],
  suggestions: { mbid: string; name: string }[],
  limit: number
): BandSearchResultItem[] {
  const seen = new Set<string>()
  const out: BandSearchResultItem[] = []

  for (const b of dbBands) {
    const key = normalizeBandSearchKey(b.name)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ kind: "db", ...b })
    if (out.length >= limit) return out
  }

  for (const a of suggestions) {
    const key = normalizeBandSearchKey(a.name)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      kind: "suggestion",
      name: a.name,
      source: "musicbrainz",
      externalId: a.mbid,
    })
    if (out.length >= limit) return out
  }

  return out
}

export async function searchBandsWithSuggestions(
  query: string,
  limit: number
): Promise<BandSearchResponse> {
  const trimmed = query.trim()
  const capped = Math.min(Math.max(limit, 1), 50)
  const dbBands = await searchBands(trimmed, capped)

  if (!isFeatureEnabled(FEATURE_FLAGS.ENABLE_EXTERNAL_BAND_SUGGEST, false)) {
    return {
      results: dbBands.map((b) => ({ kind: "db" as const, ...b })),
      externalUnavailable: false,
    }
  }

  const key = normalizeBandSearchKey(trimmed)
  const external = await loadExternalSuggestions(key, capped)
  return {
    results: mergeBandSearchResults(dbBands, external.items, capped),
    externalUnavailable: external.failed,
  }
}
