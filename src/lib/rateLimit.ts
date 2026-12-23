/**
 * Simple in-memory fixed-window rate limiter.
 *
 * This is the per-instance FALLBACK limiter. Routes do not use it directly:
 * they call `enforceRateLimit()` from `@/lib/rate-limit`, which counts against
 * the shared store and falls back to this limiter only when the store is off
 * (ENABLE_SHARED_RATE_LIMIT unset) or unavailable (ADR 0004, spec 008).
 *
 * LIMITATION: this is per-serverless-instance / per-region, not globally
 * consistent. On a multi-instance deployment the effective ceiling is
 * (instances x max). By default it fails closed when the key map is full, so
 * flooding unique keys cannot disable it.
 */

export interface RateLimiterOptions {
  /** Window length in milliseconds. */
  windowMs: number
  /** Max allowed requests per key within the window. */
  max: number
  /** Cap on distinct keys held in memory (fail-closed when exceeded). */
  maxEntries?: number
  /**
   * When full, drop the oldest counter to admit a new key, for paths where
   * refusing every newcomer would lock people out.
   */
  evictOldestWhenFull?: boolean
  /** How often to sweep expired entries. */
  cleanupIntervalMs?: number
}

export interface RateLimiter {
  /** Returns true if the request is allowed, false if the limit is exceeded. */
  check(key: string): boolean
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const {
    windowMs,
    max,
    maxEntries = 5000,
    cleanupIntervalMs = 5 * 60 * 1000,
    evictOldestWhenFull = false,
  } = options

  const entries = new Map<string, { count: number; resetAt: number }>()
  let lastCleanupAt = Date.now()

  function cleanupExpired(now: number): void {
    for (const [key, entry] of entries) {
      if (entry.resetAt < now) entries.delete(key)
    }
    lastCleanupAt = now
  }

  return {
    check(key: string): boolean {
      const now = Date.now()

      if (now - lastCleanupAt > cleanupIntervalMs) {
        cleanupExpired(now)
      }

      if (entries.size >= maxEntries && !entries.has(key)) {
        cleanupExpired(now)
        if (entries.size >= maxEntries && evictOldestWhenFull) {
          // A Map iterates in insertion order: the first key is the oldest.
          entries.delete(entries.keys().next().value!)
        } else if (entries.size >= maxEntries) {
          // Fail closed: reject new keys when the map is saturated, to prevent
          // bypass via map exhaustion (flooding unique keys).
          return false
        }
      }

      const entry = entries.get(key)
      if (!entry || now > entry.resetAt) {
        // Re-insert, so a renewed counter counts as the newest.
        entries.delete(key)
        entries.set(key, { count: 1, resetAt: now + windowMs })
        return true
      }

      if (entry.count >= max) return false

      entry.count++
      return true
    },
  }
}
