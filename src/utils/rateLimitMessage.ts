/**
 * Client-side helpers for the unified rate-limit response
 * `429 { error: "rate_limited", retryAfterSeconds: n }` (specs/008-shared-rate-limit-helper/contracts/rate-limit-responses.md).
 * Pure functions: safe to import from client components.
 */

export interface RateLimitedBody {
  error: "rate_limited"
  retryAfterSeconds: number
}

/** Returns the wait in seconds when the response is the unified 429, else null. */
export function parseRateLimited(status: number, data: unknown): number | null {
  if (status !== 429 || typeof data !== "object" || data === null) return null
  const body = data as Partial<RateLimitedBody>
  if (body.error !== "rate_limited") return null
  const seconds = Number(body.retryAfterSeconds)
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 60
}

/** German plain-language wait, e.g. "etwa 30 Sekunden" or "etwa 15 Minuten". */
export function formatWaitDe(seconds: number): string {
  if (seconds < 60) {
    return `etwa ${seconds} ${seconds === 1 ? "Sekunde" : "Sekunden"}`
  }
  const minutes = Math.ceil(seconds / 60)
  return `etwa ${minutes} ${minutes === 1 ? "Minute" : "Minuten"}`
}

/** Plain-language wait, e.g. "about 30 seconds" or "about 15 minutes". */
export function formatWait(seconds: number): string {
  if (seconds < 60) {
    return `about ${seconds} second${seconds === 1 ? "" : "s"}`
  }
  const minutes = Math.ceil(seconds / 60)
  return `about ${minutes} minute${minutes === 1 ? "" : "s"}`
}
