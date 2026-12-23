export type BandSearchDbItem = {
  kind: "db"
  id: string
  name: string
  slug: string
  url: string
  imageUrl?: string | null
  imageEnrichedAt?: Date | null
  websiteUrl?: string | null
  lastfm?: {
    url?: string | null
    genres?: string[]
    bio?: string | null
  } | null
}

export type BandSearchSuggestionItem = {
  kind: "suggestion"
  name: string
  source: "musicbrainz" | "lastfm"
  externalId?: string
}

export type BandSearchResultItem = BandSearchDbItem | BandSearchSuggestionItem

/**
 * Outcome of one external suggestion lookup. `ok: true` with no items is a
 * genuine zero-hit (or "not attempted"); `ok: false` is a failure that must
 * never be cached or mistaken for zero hits.
 */
export type ExternalSourceResult<T> = { ok: true; items: T[] } | { ok: false }

export type BandSearchResponse = {
  results: BandSearchResultItem[]
  /** True when an external source failed and no external suggestions were returned. */
  externalUnavailable: boolean
}
