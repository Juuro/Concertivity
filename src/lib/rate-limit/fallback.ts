import { createRateLimiter, type RateLimiter } from "@/lib/rateLimit"
import {
  windowSeconds,
  type RateLimit,
  type RateLimitGroupName,
} from "@/lib/rate-limit/groups"

/**
 * Per-instance fallback used when the shared store is off or unavailable.
 * One in-memory limiter per (group, scope, kind, limit); it rejects new keys
 * when full, so it never fails open. The `auth` group instead drops its oldest
 * counter, so that many addresses cannot lock everyone else out of sign-in
 * (spec 009). State is lost on restart by design.
 */
const limiters = new Map<string, RateLimiter>()

export interface FallbackResult {
  allowed: boolean
  /** Full window length: the in-memory limiter only reports allow or deny. */
  retryAfterSeconds: number
}

export function checkFallback(
  group: RateLimitGroupName,
  scope: string | undefined,
  kind: "u" | "ip",
  identifier: string,
  limit: RateLimit
): FallbackResult {
  const seconds = windowSeconds(limit.window)
  const registryKey = `${group}:${scope ?? "-"}:${kind}:${limit.max}:${limit.window}`
  let limiter = limiters.get(registryKey)
  if (!limiter) {
    limiter = createRateLimiter({
      windowMs: seconds * 1000,
      max: limit.max,
      evictOldestWhenFull: group === "auth",
    })
    limiters.set(registryKey, limiter)
  }
  return {
    allowed: limiter.check(identifier),
    retryAfterSeconds: seconds,
  }
}

export function resetFallbackForTests(): void {
  limiters.clear()
}
