/**
 * Utility module for artist data from open sources: names and websites from
 * MusicBrainz, genres from Wikidata, CC-licensed images from Wikimedia Commons.
 *
 * MusicBrainz requires max 1 request per second and a descriptive User-Agent.
 */

import { z } from "zod"
import { escapeLucene, isSameArtistName } from "@/utils/artistName"
import { isFeatureEnabled, FEATURE_FLAGS } from "./featureFlags"
import type { MusicBrainzEventSearchResponse } from "../types/musicbrainz"
import type { ExternalSourceResult } from "../types/bandSearch"

const USER_AGENT = "ConcertsApp/1.0.0 (https://github.com/Juuro/concerts)"
const IMAGE_THUMBNAIL_WIDTH = 500

// Rate limiting infrastructure (MusicBrainz: max 1 req/sec)
const MIN_REQUEST_INTERVAL = 1100 // slightly over 1s to stay safe
const GLOBAL_RATE_LIMIT_COOLDOWN = 120_000 // 2 minutes
const MAX_NETWORK_RETRIES = 2
const MAX_RATE_LIMIT_RETRIES = 1
// Short, because band suggestions wait for the same request slot meanwhile
const RATE_LIMIT_RETRY_DELAY = 2_000
const FETCH_TIMEOUT = 10_000 // 10 seconds

// Build-time cache to prevent duplicate API calls during static generation
const imageCache = new Map<string, string | null>()
// Track pending requests to prevent duplicate concurrent calls
const pendingRequests = new Map<string, Promise<string | null>>()

// Separate caches for website URL lookups
const websiteCache = new Map<string, string | null>()
const websitePendingRequests = new Map<string, Promise<string | null>>()

/**
 * Data returned from MusicBrainz artist lookup.
 */
interface MusicBrainzArtistData {
  wikidataId: string | null
  officialHomepage: string | null
}

let globalRateLimitUntil = 0
let lastGlobalRateLimitLogAt = 0

const MAX_CONCURRENT_REQUESTS = 1
let inFlightRequests = 0
const requestWaiters: Array<() => void> = []
let nextAllowedRequestAt = 0

async function sleep(ms: number): Promise<void> {
  if (ms <= 0) return
  await new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Check if an error is a transient network error that should be retried.
 */
function isRetryableNetworkError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : ""
  const code = (error as NodeJS.ErrnoException)?.code
  const name = error instanceof Error ? error.name : ""

  return (
    name === "AbortError" ||
    /timeout|timed out|econnreset|econnrefused|socket hang up|fetch failed/i.test(
      message
    ) ||
    ["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EPIPE", "ENOTFOUND"].includes(
      code || ""
    )
  )
}

/**
 * Fetch with timeout to prevent hanging requests.
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = FETCH_TIMEOUT
): Promise<Response> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } finally {
    clearTimeout(timeoutId)
  }
}

/** Wait for the request slot. With `maxWaitMs`, throws when it stays taken. */
async function acquireRequestSlot(maxWaitMs?: number): Promise<void> {
  if (inFlightRequests < MAX_CONCURRENT_REQUESTS) {
    inFlightRequests += 1
    return
  }
  await new Promise<void>((resolve, reject) => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined
    const waiter = () => {
      clearTimeout(timeoutId)
      resolve()
    }
    requestWaiters.push(waiter)
    if (maxWaitMs === undefined) return
    timeoutId = setTimeout(() => {
      // Leave the queue, or the slot would later go to nobody.
      requestWaiters.splice(requestWaiters.indexOf(waiter), 1)
      reject(new Error("MusicBrainz request slot is busy"))
    }, maxWaitMs)
  })
  inFlightRequests += 1
}

function releaseRequestSlot(): void {
  inFlightRequests = Math.max(0, inFlightRequests - 1)
  const next = requestWaiters.shift()
  if (next) next()
}

async function waitForNextRequestWindow(): Promise<void> {
  const now = Date.now()
  if (now < nextAllowedRequestAt) {
    await sleep(nextAllowedRequestAt - now)
  }
  nextAllowedRequestAt = Date.now() + MIN_REQUEST_INTERVAL
}

/** Only the fields we read; anything else is ignored. */
const artistSchema = z.object({ id: z.string(), name: z.string() })
// `artists` must be present: a 200 without it (e.g. an error body) is not a
// genuine zero-hit and must not be cached as one.
const artistSearchSchema = z.object({ artists: z.array(z.unknown()) })

/**
 * Read the artists of a search response. Keeps valid entries, as one odd entry
 * must not discard the rest. Throws when the response is not usable.
 */
function parseArtists(body: unknown): z.infer<typeof artistSchema>[] {
  const raw = artistSearchSchema.parse(body).artists
  const artists = raw.flatMap(
    (entry) => artistSchema.safeParse(entry).data ?? []
  )
  if (raw.length > 0 && artists.length === 0) {
    throw new Error("MusicBrainz search returned no usable artist")
  }
  return artists
}

/**
 * `fetchWithTimeout` stops its timer once headers arrive, so a server that
 * stalls the body would hold the request slot forever. Bound the body read too.
 */
async function readJsonWithTimeout(
  response: Response,
  timeoutMs: number = FETCH_TIMEOUT
): Promise<unknown> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error("Response body timed out")),
      timeoutMs
    )
  })
  try {
    return await Promise.race([response.json(), timeout])
  } finally {
    clearTimeout(timeoutId)
  }
}

/**
 * Step 1: Search MusicBrainz for the artist and return the MBID and matched name.
 * Must run inside the request slot.
 */
async function findMusicBrainzArtist(
  artistName: string
): Promise<{ mbid: string; name: string } | null> {
  await waitForNextRequestWindow()

  const encoded = encodeURIComponent(escapeLucene(artistName))
  const url = `https://musicbrainz.org/ws/2/artist/?query=artist:${encoded}&fmt=json&limit=5`

  const response = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  })

  if (response.status === 503) {
    throw new Error("MusicBrainz rate limit (503)")
  }

  if (!response.ok) {
    throw new Error(`MusicBrainz search failed: ${response.status}`)
  }

  const artists = parseArtists(await readJsonWithTimeout(response))
  if (artists.length === 0) return null

  // Prefer an equal name, fall back to highest score
  const exactMatch = artists.find((a) => isSameArtistName(a.name, artistName))
  const bestMatch = exactMatch || artists[0]

  return { mbid: bestMatch.id, name: bestMatch.name }
}

/** A user waits for the name check, so it must not queue behind long lookups. */
const NAME_CHECK_MAX_WAIT = 5_000

/**
 * Find the artist for a name, for the name check. Waits up to 5 seconds for its
 * turn and repeats once after a 503. Throws on failure, but
 * does not pause other lookups: a single user's check is no reason for that.
 * Finds nothing when `ENABLE_MUSICBRAINZ` is off.
 */
export async function searchMusicBrainzArtist(
  artistName: string
): Promise<{ mbid: string; name: string } | null> {
  if (!isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ, true)) {
    return null
  }

  await acquireRequestSlot(NAME_CHECK_MAX_WAIT)
  try {
    return await retryOnceAfterRateLimit(
      () => findMusicBrainzArtist(artistName),
      `"${artistName}" (name check)`
    )
  } finally {
    releaseRequestSlot()
  }
}

/**
 * Wait applied before the single retry of a 503 on the suggest endpoint:
 * the source's `retry-after` hint (seconds), defaulting to and never below 1s,
 * capped at 2s so the autocomplete dropdown stays responsive.
 */
const SUGGEST_RETRY_MIN_MS = 1000
const SUGGEST_RETRY_MAX_MS = 2000

/** Autocomplete should fail fast: much shorter than the enrichment timeout. */
const SUGGEST_FETCH_TIMEOUT = 4_000

/**
 * Failures are not cached, so after a timeout, network error or 5xx (non-503)
 * status, further suggest lookups fail fast for a short while instead of each
 * keystroke queueing another slow attempt. Separate from the 503 cooldown so
 * enrichment calls are not paused by it.
 */
const SUGGEST_FAILURE_COOLDOWN = 15_000
let suggestFailureUntil = 0

function suggestRetryDelayMs(retryAfter: string | null | undefined): number {
  const seconds = retryAfter ? Number(retryAfter) : NaN
  const ms = Number.isFinite(seconds) ? seconds * 1000 : SUGGEST_RETRY_MIN_MS
  return Math.min(Math.max(ms, SUGGEST_RETRY_MIN_MS), SUGGEST_RETRY_MAX_MS)
}

/**
 * Search MusicBrainz for artists and return up to `limit` matches (for autosuggest).
 *
 * Returns `{ ok: true, items }` for a genuine answer (including zero hits) and
 * `{ ok: false }` for any failure (cooldown, timeout, network error, bad status),
 * so callers can avoid caching failures and can tell users suggestions are
 * unavailable. A 503 is retried exactly once after the source's retry-after
 * hint; the global cooldown is armed only if the retry also gets a 503.
 *
 * The whole attempt, retry wait included, holds the shared request slot so the
 * retry cannot overlap another request and break MusicBrainz's 1 req/s limit.
 */
export async function searchMusicBrainzArtists(
  artistName: string,
  limit: number
): Promise<ExternalSourceResult<{ mbid: string; name: string }>> {
  const trimmed = artistName.trim()
  if (!trimmed || limit <= 0) return { ok: true, items: [] }

  const unavailableNow = () =>
    Date.now() < globalRateLimitUntil || Date.now() < suggestFailureUntil
  if (unavailableNow()) return { ok: false }

  const safeLimit = Math.min(Math.max(limit, 1), 25)
  const encoded = encodeURIComponent(escapeLucene(trimmed))
  const url = `https://musicbrainz.org/ws/2/artist/?query=artist:${encoded}&fmt=json&limit=${safeLimit}`
  const request = () =>
    fetchWithTimeout(
      url,
      {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
      },
      SUGGEST_FETCH_TIMEOUT
    )
  const armFailureCooldown = () => {
    suggestFailureUntil = Date.now() + SUGGEST_FAILURE_COOLDOWN
  }

  await acquireRequestSlot()
  try {
    // Another request may have failed while this one waited for the slot.
    if (unavailableNow()) return { ok: false }

    await waitForNextRequestWindow()

    let response: Response
    try {
      response = await request()
    } catch {
      armFailureCooldown()
      console.warn("MusicBrainz artist suggest unavailable: request failed")
      return { ok: false }
    }

    if (response.status === 503) {
      const delay = suggestRetryDelayMs(response.headers?.get("retry-after"))
      console.warn(
        `MusicBrainz artist suggest got 503; retrying once after ${delay}ms`
      )
      await sleep(delay)
      try {
        response = await request()
      } catch {
        nextAllowedRequestAt = Date.now() + MIN_REQUEST_INTERVAL
        armFailureCooldown()
        console.warn("MusicBrainz artist suggest unavailable: retry failed")
        return { ok: false }
      }
      nextAllowedRequestAt = Date.now() + MIN_REQUEST_INTERVAL

      if (response.status === 503) {
        globalRateLimitUntil = Math.max(
          globalRateLimitUntil,
          Date.now() + GLOBAL_RATE_LIMIT_COOLDOWN
        )
        console.warn("MusicBrainz artist suggest unavailable: 503 after retry")
        return { ok: false }
      }
    }

    if (!response.ok) {
      // A 4xx is about this one query (e.g. unbalanced Lucene syntax), not the
      // service: fail this request only, never everyone's for 15s.
      if (response.status >= 500) armFailureCooldown()
      console.error(
        `MusicBrainz artist search (suggest) failed: ${response.status}`
      )
      return { ok: false }
    }

    let artists: z.infer<typeof artistSchema>[]
    try {
      artists = parseArtists(
        await readJsonWithTimeout(response, SUGGEST_FETCH_TIMEOUT)
      )
    } catch {
      console.warn("MusicBrainz artist suggest unavailable: invalid response")
      return { ok: false }
    }

    return {
      ok: true,
      items: artists
        .slice(0, safeLimit)
        .map((a) => ({ mbid: a.id, name: a.name })),
    }
  } finally {
    releaseRequestSlot()
  }
}

/**
 * Search MusicBrainz for an event (festival) by name.
 * Returns the matched event name or null if not found.
 */
export async function searchMusicBrainzEvent(
  eventName: string
): Promise<{ name: string } | null> {
  if (!eventName.trim()) return null

  // Check global circuit breaker
  if (Date.now() < globalRateLimitUntil) return null

  const encoded = encodeURIComponent(eventName)
  const url = `https://musicbrainz.org/ws/2/event?query=${encoded}&fmt=json&limit=5`

  await waitForNextRequestWindow()

  const response = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  })

  if (response.status === 503) {
    globalRateLimitUntil = Math.max(
      globalRateLimitUntil,
      Date.now() + GLOBAL_RATE_LIMIT_COOLDOWN
    )
    return null
  }

  if (!response.ok) {
    console.error(`MusicBrainz event search failed: ${response.status}`)
    return null
  }

  const data: MusicBrainzEventSearchResponse = await response.json()
  const events = data.events || []

  if (events.length === 0) return null

  // Prefer exact case-insensitive name match, fall back to highest score
  const exactMatch = events.find(
    (e) => e.name.toLowerCase() === eventName.toLowerCase()
  )
  const bestMatch = exactMatch || events[0]

  return { name: bestMatch.name }
}

const artistLookupSchema = z.object({
  relations: z.array(z.unknown()).nullish(),
})
const relationSchema = z.object({
  type: z.string(),
  url: z.object({ resource: z.string() }),
})

/**
 * Step 2: Look up the artist by MBID to get URL relations (including Wikidata link and official homepage).
 */
async function lookupMusicBrainzArtist(
  mbid: string
): Promise<MusicBrainzArtistData> {
  await waitForNextRequestWindow()

  const url = `https://musicbrainz.org/ws/2/artist/${mbid}?fmt=json&inc=url-rels`

  const response = await fetchWithTimeout(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  })

  if (response.status === 503) {
    throw new Error("MusicBrainz rate limit (503)")
  }

  if (!response.ok) {
    throw new Error(`MusicBrainz lookup failed: ${response.status}`)
  }

  const body = artistLookupSchema.parse(await readJsonWithTimeout(response))
  const relations = (body.relations ?? []).flatMap(
    (relation) => relationSchema.safeParse(relation).data ?? []
  )

  // Extract Wikidata ID
  const wikidataRelation = relations.find((r) => r.type === "wikidata")
  let wikidataId: string | null = null
  if (wikidataRelation) {
    // Extract entity ID from URL like "https://www.wikidata.org/wiki/Q483"
    const wikidataUrl = wikidataRelation.url.resource
    const entityId = wikidataUrl.split("/").pop()
    wikidataId = entityId && /^Q\d+$/.test(entityId) ? entityId : null
  }

  // Extract official homepage URL
  const homepageRelation = relations.find((r) => r.type === "official homepage")
  const officialHomepage = homepageRelation?.url.resource || null

  return { wikidataId, officialHomepage }
}

const wikidataResponseSchema = z.object({
  entities: z.record(z.string(), z.unknown()),
})

async function fetchWikidataEntities(
  params: Record<string, string>
): Promise<Record<string, unknown>> {
  const query = new URLSearchParams({
    action: "wbgetentities",
    format: "json",
    ...params,
  })
  const response = await fetchWithTimeout(
    `https://www.wikidata.org/w/api.php?${query}`,
    { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } }
  )
  if (!response.ok) {
    throw new Error(`Wikidata lookup failed: ${response.status}`)
  }
  return wikidataResponseSchema.parse(await readJsonWithTimeout(response))
    .entities
}

const imageClaimsSchema = z.object({
  claims: z.object({ P18: z.array(z.unknown()) }),
})
const imageClaimSchema = z.object({
  mainsnak: z.object({ datavalue: z.object({ value: z.string() }) }),
})

/**
 * Step 3: Get the image filename from Wikidata's P18 (image) property.
 */
async function getWikidataImageFilename(
  wikidataId: string
): Promise<string | null> {
  const entities = await fetchWikidataEntities({
    ids: wikidataId,
    props: "claims",
  })
  const claims = imageClaimsSchema.safeParse(entities[wikidataId]).data?.claims
  const [first] = claims?.P18 ?? []
  return (
    imageClaimSchema.safeParse(first).data?.mainsnak.datavalue.value || null
  )
}

const MAX_GENRES = 5
/** Wikidata's limit of entries per request. */
const MAX_WIKIDATA_IDS = 50

// Claims and names are checked one by one, so one odd genre does not cost the
// rest. An entry without any claims or names has `[]` in place of the object.
const genreClaimsSchema = z.object({
  claims: z.object({ P136: z.array(z.unknown()) }),
})
const genreClaimSchema = z.object({
  rank: z.enum(["preferred", "normal"]), // the third rank is "deprecated"
  mainsnak: z.object({
    datavalue: z.object({
      value: z.object({ id: z.string().regex(/^Q\d+$/) }),
    }),
  }),
})
const genreNameSchema = z.object({
  labels: z.object({ en: z.object({ value: z.string().trim().min(1) }) }),
})

/**
 * Get up to 5 English genre names from Wikidata's P136 (genre) property:
 * preferred ones first, then in the order listed.
 */
async function getWikidataGenres(wikidataId: string): Promise<string[]> {
  const [entity] = Object.values(
    await fetchWikidataEntities({ ids: wikidataId, props: "claims" })
  )
  const claims = (
    genreClaimsSchema.safeParse(entity).data?.claims.P136 ?? []
  ).flatMap((claim) => genreClaimSchema.safeParse(claim).data ?? [])
  const ids = [
    ...claims.filter((claim) => claim.rank === "preferred"),
    ...claims.filter((claim) => claim.rank === "normal"),
  ]
    .map((claim) => claim.mainsnak.datavalue.value.id)
    .slice(0, MAX_WIKIDATA_IDS)
  if (ids.length === 0) return []

  // Names shared by many languages have no English entry of their own
  // ("punk rock"), hence the fallback.
  const entries = await fetchWikidataEntities({
    ids: ids.join("|"),
    props: "labels",
    languages: "en",
    languagefallback: "1",
  })
  const names = new Map<string, string>()
  for (const id of ids) {
    const name = genreNameSchema.safeParse(entries[id]).data?.labels.en.value
    if (name && !names.has(name.toLowerCase())) {
      names.set(name.toLowerCase(), name)
    }
  }
  return [...names.values()].slice(0, MAX_GENRES)
}

const commonsResponseSchema = z.object({
  query: z
    .object({ pages: z.record(z.string(), z.unknown()).optional() })
    .optional(),
})
const commonsPageSchema = z.object({
  imageinfo: z.array(
    z.object({ url: z.string().optional(), thumburl: z.string().optional() })
  ),
})

/**
 * Step 4: Convert a Wikimedia Commons filename to a thumbnail URL.
 */
async function getWikimediaCommonsUrl(
  filename: string,
  width = IMAGE_THUMBNAIL_WIDTH
): Promise<string | null> {
  const encoded = encodeURIComponent(filename)
  const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=File:${encoded}&prop=imageinfo&iiprop=url&iiurlwidth=${width}&format=json`

  const response = await fetchWithTimeout(url, {
    headers: { Accept: "application/json" },
  })

  if (!response.ok) {
    throw new Error(`Wikimedia Commons lookup failed: ${response.status}`)
  }

  const body = commonsResponseSchema.parse(await readJsonWithTimeout(response))
  const pages = body.query?.pages
  if (!pages) return null

  const pageId = Object.keys(pages)[0]
  if (!pageId || pageId === "-1") return null

  const imageInfo = commonsPageSchema.safeParse(pages[pageId]).data
    ?.imageinfo[0]
  return imageInfo?.thumburl || imageInfo?.url || null
}

interface ResolvedArtist extends MusicBrainzArtistData {
  /** The name MusicBrainz matched, which may differ from the one searched for. */
  name: string
}

/**
 * Artists resolved a moment ago, so that the image, website and genre lookups
 * for one band need two MusicBrainz requests in total instead of two each.
 * Only saves requests: a miss repeats the lookup.
 */
const RESOLVED_ARTIST_TTL = 10 * 60_000
const RESOLVED_ARTIST_LIMIT = 500
const resolvedArtists = new Map<
  string,
  { artist: ResolvedArtist | null; expiresAt: number }
>()

/**
 * Steps 1 and 2 combined: find the artist and its links. Returns null when
 * MusicBrainz has no such artist; throws (and remembers nothing) on failure.
 * Must run inside the request slot.
 */
async function resolveArtist(
  artistName: string
): Promise<ResolvedArtist | null> {
  const key = artistName.toLowerCase().trim()
  const known = resolvedArtists.get(key)
  if (known && Date.now() < known.expiresAt) return known.artist

  const match = await findMusicBrainzArtist(artistName)
  const artist = match
    ? { name: match.name, ...(await lookupMusicBrainzArtist(match.mbid)) }
    : null

  resolvedArtists.delete(key)
  if (resolvedArtists.size >= RESOLVED_ARTIST_LIMIT) {
    const oldest = resolvedArtists.keys().next().value
    if (oldest !== undefined) resolvedArtists.delete(oldest)
  }
  resolvedArtists.set(key, {
    artist,
    expiresAt: Date.now() + RESOLVED_ARTIST_TTL,
  })
  return artist
}

/** One kind of per-artist lookup; `runArtistLookup` adds everything around it. */
interface ArtistLookup<T> {
  /** Named in the error log, e.g. "image". */
  subject: string
  /** Added after the artist name in the other logs, e.g. " (website)". */
  logSuffix: string
  /** Omit for lookups whose misses are worth repeating. */
  cache?: Map<string, T | null>
  pending: Map<string, Promise<T | null>>
  fetch: (artistName: string) => Promise<T | null>
}

/** A 503 from MusicBrainz, or from Wikidata or Commons during an image lookup. */
function isRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /rate limit|503/i.test(message)
}

/**
 * Run a request, repeating it once after a 503. MusicBrainz also answers 503
 * when it is busy overall, so a single one is no reason to pause everything.
 * Must run inside the request slot, so nothing else is sent during the wait.
 */
async function retryOnceAfterRateLimit<T>(
  request: () => Promise<T>,
  subject: string
): Promise<T> {
  try {
    return await request()
  } catch (error: unknown) {
    if (!isRateLimitError(error)) throw error
    console.warn(
      `MusicBrainz rate limit for ${subject}. Retrying after ${RATE_LIMIT_RETRY_DELAY}ms...`
    )
    await sleep(RATE_LIMIT_RETRY_DELAY)
    return request()
  }
}

/**
 * Run a lookup behind the feature flag, the rate-limit cooldown, the result
 * cache, in-flight deduplication, the shared request slot and bounded retries.
 *
 * Resolves to null when nothing was found or the lookup failed; never rejects.
 */
async function runArtistLookup<T>(
  lookup: ArtistLookup<T>,
  artistName: string,
  retryCount: number
): Promise<T | null> {
  const { subject, logSuffix, cache, pending } = lookup

  if (!isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ, true)) {
    return null
  }

  if (!artistName.trim()) {
    return null
  }

  // Global circuit breaker
  if (Date.now() < globalRateLimitUntil) {
    if (Date.now() - lastGlobalRateLimitLogAt > 10_000) {
      lastGlobalRateLimitLogAt = Date.now()
      console.warn(
        `MusicBrainz calls paused due to recent rate limiting (cooldown ends in ${Math.max(0, globalRateLimitUntil - Date.now())}ms)`
      )
    }
    return null
  }

  const cacheKey = artistName.toLowerCase().trim()

  // Return cached result
  if (cache?.has(cacheKey)) {
    return cache.get(cacheKey) ?? null
  }

  // Return pending request
  if (pending.has(cacheKey)) {
    return pending.get(cacheKey)!
  }

  const requestPromise = (async (): Promise<T | null> => {
    await acquireRequestSlot()
    try {
      // Re-check circuit breaker inside slot
      if (Date.now() < globalRateLimitUntil) {
        return null
      }

      const request = () => lookup.fetch(artistName)
      const result =
        retryCount < MAX_RATE_LIMIT_RETRIES
          ? await retryOnceAfterRateLimit(
              request,
              `"${artistName}"${logSuffix}`
            )
          : await request()
      cache?.set(cacheKey, result)
      return result
    } catch (error: unknown) {
      // Still rate limited after the retry: pause all lookups for a while
      if (isRateLimitError(error)) {
        globalRateLimitUntil = Math.max(
          globalRateLimitUntil,
          Date.now() + GLOBAL_RATE_LIMIT_COOLDOWN
        )
        console.warn(
          `MusicBrainz rate limit for "${artistName}"${logSuffix}. Skipping.`
        )
        cache?.set(cacheKey, null)
        return null
      }

      // Handle transient network errors (ECONNRESET, timeouts, etc.)
      if (isRetryableNetworkError(error)) {
        if (retryCount < MAX_NETWORK_RETRIES) {
          const retryDelay = 1000 * Math.pow(2, retryCount) // 1s, 2s, 4s
          console.warn(
            `MusicBrainz network error for "${artistName}"${logSuffix}. Retrying after ${retryDelay}ms... (attempt ${retryCount + 1}/${MAX_NETWORK_RETRIES})`
          )

          pending.delete(cacheKey)
          await sleep(retryDelay)
          return runArtistLookup(lookup, artistName, retryCount + 1)
        }

        console.error(
          `MusicBrainz network error for "${artistName}"${logSuffix} after ${MAX_NETWORK_RETRIES} retries. Giving up.`
        )
        // Don't cache transient errors - allow retry on next page visit
        return null
      }

      console.error(
        `Error fetching MusicBrainz ${subject} for "${artistName}":`,
        error
      )
      // Permanent (non-network) failure
      cache?.set(cacheKey, null)
      return null
    } finally {
      pending.delete(cacheKey)
      releaseRequestSlot()
    }
  })()

  pending.set(cacheKey, requestPromise)
  return requestPromise
}

const imageLookup: ArtistLookup<string> = {
  subject: "image",
  logSuffix: "",
  cache: imageCache,
  pending: pendingRequests,
  fetch: async (artistName) => {
    // Steps 1 and 2: Find the artist and its Wikidata ID
    const artist = await resolveArtist(artistName)
    if (!artist) {
      console.warn(`Artist "${artistName}" not found in MusicBrainz`)
      return null
    }
    if (!artist.wikidataId) return null

    // Step 3: Get image filename from Wikidata
    const filename = await getWikidataImageFilename(artist.wikidataId)
    if (!filename) return null

    // Step 4: Get thumbnail URL from Wikimedia Commons
    return getWikimediaCommonsUrl(filename)
  },
}

const websiteLookup: ArtistLookup<string> = {
  subject: "website",
  logSuffix: " (website)",
  cache: websiteCache,
  pending: websitePendingRequests,
  fetch: async (artistName) => {
    const artist = await resolveArtist(artistName)
    return artist?.officialHomepage ?? null
  },
}

const genreLookup: ArtistLookup<string[]> = {
  subject: "genres",
  logSuffix: " (genres)",
  pending: new Map(),
  fetch: async (artistName) => {
    const artist = await resolveArtist(artistName)
    // The best hit can be another artist. Saved genres are never replaced, so
    // only an equal name counts.
    if (!artist?.wikidataId || !isSameArtistName(artist.name, artistName)) {
      return null
    }

    try {
      return await getWikidataGenres(artist.wikidataId)
    } catch (error) {
      if (isRetryableNetworkError(error)) throw error
      // Handled here because the runner would take a Wikidata 503 for a
      // MusicBrainz rate limit and pause all lookups.
      console.warn(`No genres for "${artistName}":`, error)
      return null
    }
  },
}

/**
 * Fetch a CC-licensed artist image URL via MusicBrainz → Wikidata → Wikimedia Commons.
 *
 * Returns a thumbnail URL from thumb.wikimedia.org or upload.wikimedia.org (both
 * allowed in next.config.mjs and proxy.ts), or null if no image was found.
 */
export async function getArtistImageUrl(
  artistName: string,
  retryCount = 0
): Promise<string | null> {
  return runArtistLookup(imageLookup, artistName, retryCount)
}

/**
 * Fetch an artist's official website URL via MusicBrainz.
 *
 * Returns the official homepage URL or null if not found.
 */
export async function getArtistWebsiteUrl(
  artistName: string,
  retryCount = 0
): Promise<string | null> {
  return runArtistLookup(websiteLookup, artistName, retryCount)
}

/**
 * Fetch up to 5 genre names for an artist via MusicBrainz → Wikidata.
 *
 * Returns an empty list when there are none, when MusicBrainz only knows an
 * artist with a different name, or when a lookup failed. Never rejects.
 */
export async function getArtistGenres(artistName: string): Promise<string[]> {
  return (await runArtistLookup(genreLookup, artistName, 0)) ?? []
}
