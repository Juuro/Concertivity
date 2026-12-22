import { Ratelimit } from "@upstash/ratelimit"
import { Redis } from "@upstash/redis"
import { FEATURE_FLAGS, isFeatureEnabled } from "@/utils/featureFlags"
import { hasHashSecret } from "@/lib/rate-limit/clientIp"
import {
  windowSeconds,
  type RateLimit,
  type RateLimitGroupName,
} from "@/lib/rate-limit/groups"

/**
 * Shared counter store (Upstash Redis, sliding window). This is the only file
 * that imports the Upstash packages, so the vendor can be swapped or mocked in
 * one place (spec 008, research R1-R4).
 */

/** Time budget for one store call (research R3). */
export const STORE_TIMEOUT_MS = 1500

export type StoreFailureReason =
  | "error"
  | "timeout"
  | "malformed"
  | "not-enabled"

/**
 * The store could not give an answer. Carries a coarse reason only, never the
 * underlying error text, so nothing sensitive reaches logs or Sentry.
 */
export class StoreUnavailableError extends Error {
  readonly reason: StoreFailureReason

  constructor(reason: StoreFailureReason) {
    super(`Rate-limit store unavailable (${reason})`)
    this.name = "StoreUnavailableError"
    this.reason = reason
  }
}

/** True when ENABLE_SHARED_RATE_LIMIT is on (FR-017). */
export function hasStoreFlag(): boolean {
  return isFeatureEnabled(FEATURE_FLAGS.ENABLE_SHARED_RATE_LIMIT, false)
}

/**
 * True only when the flag is on and the URL, token and hash secret are all
 * present. A flag that is on while a variable is missing is a store failure,
 * not a silent downgrade.
 */
export function isStoreEnabled(): boolean {
  return (
    hasStoreFlag() &&
    Boolean(process.env.KV_REST_API_URL) &&
    Boolean(process.env.KV_REST_API_TOKEN) &&
    hasHashSecret()
  )
}

let redisClient: Redis | null = null
const limiters = new Map<string, Ratelimit>()

function getRedis(): Redis {
  if (!redisClient) {
    redisClient = new Redis({
      url: process.env.KV_REST_API_URL as string,
      token: process.env.KV_REST_API_TOKEN as string,
    })
  }
  return redisClient
}

function getRatelimit(
  group: RateLimitGroupName,
  scope: string | undefined,
  kind: "u" | "ip",
  limit: RateLimit
): Ratelimit {
  const prefix = `rl:${group}${scope ? `:${scope}` : ""}:${kind}`
  const cacheKey = `${prefix}:${limit.max}:${limit.window}`
  let ratelimit = limiters.get(cacheKey)
  if (!ratelimit) {
    ratelimit = new Ratelimit({
      redis: getRedis(),
      limiter: Ratelimit.slidingWindow(limit.max, limit.window),
      prefix,
      timeout: STORE_TIMEOUT_MS,
    })
    limiters.set(cacheKey, ratelimit)
  }
  return ratelimit
}

export interface StoreCheckInput {
  group: RateLimitGroupName
  scope: string | undefined
  kind: "u" | "ip"
  /** `userId`, or the keyed hash of the client address. */
  identifier: string
  limit: RateLimit
}

export interface StoreCheckResult {
  success: boolean
  /** Window length of the limit in seconds (research R10), not the store's reset. */
  retryAfterSeconds: number
}

/**
 * Count one request against the shared store. Throws StoreUnavailableError on
 * any thrown error, on the library's timeout result (which it reports as
 * success), or on a malformed result.
 */
export async function checkStore(
  input: StoreCheckInput
): Promise<StoreCheckResult> {
  if (!isStoreEnabled()) throw new StoreUnavailableError("not-enabled")

  let result: Awaited<ReturnType<Ratelimit["limit"]>>
  try {
    const ratelimit = getRatelimit(
      input.group,
      input.scope,
      input.kind,
      input.limit
    )
    result = await ratelimit.limit(input.identifier)
  } catch {
    throw new StoreUnavailableError("error")
  }

  if (!result || typeof result.success !== "boolean") {
    throw new StoreUnavailableError("malformed")
  }
  if (result.reason === "timeout") {
    throw new StoreUnavailableError("timeout")
  }
  // Background work (analytics, multi-region sync) is not used here; make sure
  // a failure in it can never become an unhandled rejection.
  void Promise.resolve(result.pending).catch(() => undefined)

  return {
    success: result.success,
    retryAfterSeconds: windowSeconds(input.limit.window),
  }
}

export function resetStoreForTests(): void {
  redisClient = null
  limiters.clear()
}
