import { unstable_cache } from "next/cache"
import * as Sentry from "@sentry/nextjs"
import { searchBands, type TransformedBand } from "@/lib/bands"
import { isFeatureEnabled, FEATURE_FLAGS } from "@/utils/featureFlags"
import { searchMusicBrainzArtists } from "@/utils/musicbrainz"
import { searchLastFmArtists } from "@/utils/lastfm"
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

// One cache entry per source: a failure throws (and is not stored), a genuine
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

const fetchLastFmSuggestionsCached = unstable_cache(
  async (normalizedQuery: string, cap: number) => {
    const result = await searchLastFmArtists(normalizedQuery, cap)
    if (!result.ok) throw new ExternalSourceUnavailableError("lastfm")
    return result.items
  },
  ["band-search-lastfm-suggestions"],
  { revalidate: 120 }
)

async function settleSource<T>(
  source: "musicbrainz" | "lastfm",
  load: () => Promise<T[]>
): Promise<{ items: T[]; failed: boolean }> {
  try {
    return { items: await load(), failed: false }
  } catch (error) {
    if (error instanceof ExternalSourceUnavailableError) {
      // Adapters already logged the cause; record the outcome only (no query text).
      console.warn(`Band suggestions: ${source} unavailable`)
    } else {
      Sentry.captureException(error, { tags: { area: "band-suggest", source } })
      console.error(`Band suggestions: ${source} failed unexpectedly`)
    }
    return { items: [], failed: true }
  }
}

async function loadExternalSuggestions(
  normalizedQuery: string,
  mbCap: number,
  lfCap: number
): Promise<{
  mb: { mbid: string; name: string }[]
  lf: { name: string; listeners?: number }[]
  failed: boolean
}> {
  if (!isFeatureEnabled(FEATURE_FLAGS.ENABLE_EXTERNAL_BAND_SUGGEST, false)) {
    return { mb: [], lf: [], failed: false }
  }
  const lastfmEnabled = isFeatureEnabled(FEATURE_FLAGS.ENABLE_LASTFM, true)

  const [mb, lf] = await Promise.all([
    settleSource("musicbrainz", () =>
      fetchMusicBrainzSuggestionsCached(normalizedQuery, mbCap)
    ),
    lastfmEnabled
      ? settleSource("lastfm", () =>
          fetchLastFmSuggestionsCached(normalizedQuery, lfCap)
        )
      : Promise.resolve({ items: [], failed: false }),
  ])
  return { mb: mb.items, lf: lf.items, failed: mb.failed || lf.failed }
}

export function mergeBandSearchResults(
  dbBands: Omit<TransformedBand, "concert">[],
  external: {
    mb: { mbid: string; name: string }[]
    lf: { name: string; listeners?: number }[]
  },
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

  for (const a of external.mb) {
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

  for (const a of external.lf) {
    const key = normalizeBandSearchKey(a.name)
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      kind: "suggestion",
      name: a.name,
      source: "lastfm",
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
  const external = await loadExternalSuggestions(key, capped, capped)
  return {
    results: mergeBandSearchResults(dbBands, external, capped),
    // Only when a source failed AND nothing external came back; a partial
    // outage with usable suggestions is not surfaced to the user.
    externalUnavailable:
      external.failed && external.mb.length === 0 && external.lf.length === 0,
  }
}
