import * as Sentry from "@sentry/nextjs"
import { checkFallback } from "@/lib/rate-limit/fallback"
import { getClientAddress, hashAddress } from "@/lib/rate-limit/clientIp"
import {
  resolveLimits,
  type RateLimit,
  type RateLimitOptions,
  type ResolvedLimits,
} from "@/lib/rate-limit/groups"
import {
  limitedResponse,
  noAddressResponse,
  unavailableResponse,
} from "@/lib/rate-limit/responses"
import {
  checkStore,
  hasStoreFlag,
  StoreUnavailableError,
} from "@/lib/rate-limit/store"

interface Check {
  kind: "u" | "ip"
  /** Raw user id or raw client address; hashed only for the shared store. */
  subject: string
  limit: RateLimit
}

interface Verdict {
  allowed: boolean
  retryAfterSeconds: number
}

const REPORT_INTERVAL_MS = 60_000
const lastReportAt = new Map<string, number>()

/**
 * Report a store failure at most once per minute per group and scope on each
 * instance, so a failure on one route cannot hide a failure on another.
 * Carries only the group, scope and a coarse reason: no address, hash or user
 * id.
 */
function reportStoreFailure(limits: ResolvedLimits, reason: string): void {
  const now = Date.now()
  const key = `${limits.group}:${limits.scope ?? ""}`
  const last = lastReportAt.get(key)
  if (last !== undefined && now - last < REPORT_INTERVAL_MS) return
  lastReportAt.set(key, now)
  const fields = {
    event: "rate_limit_store_unavailable",
    group: limits.group,
    scope: limits.scope ?? null,
    reason,
  }
  console.error("[rate-limit]", fields)
  Sentry.captureMessage("Rate-limit store unavailable", {
    level: "warning",
    extra: fields,
  })
}

export function resetReporterForTests(): void {
  lastReportAt.clear()
}

/**
 * Which checks apply (spec FR-004, FR-005, clarifications Q1, Q2, Q4).
 * Returns null when the request must be refused because it is anonymous (or
 * the route has no user limit) and no client address can be determined.
 */
function planChecks(
  limits: ResolvedLimits,
  userId: string | undefined,
  address: string | null
): Check[] | null {
  const checks: Check[] = []
  const countByUser = Boolean(userId && limits.user)

  if (countByUser && userId && limits.user) {
    checks.push({ kind: "u", subject: userId, limit: limits.user })
  }

  const needAddress = !countByUser || limits.signedIn === "both"
  if (needAddress && limits.ip) {
    if (address) {
      checks.push({ kind: "ip", subject: address, limit: limits.ip })
    } else if (!countByUser) {
      return null
    }
    // Signed-in with no address: counted by account only (Q2).
  }

  if (checks.length === 0) {
    if (!address && !countByUser) return null
    // A user-only limit reached by an anonymous caller is a wiring mistake:
    // such a route must verify the session before calling the helper.
    throw new Error(
      `Rate-limit group "${limits.group}" has no limit that applies to this caller`
    )
  }
  return checks
}

/**
 * Run every check against the store at the same time, so a request that has
 * both a user and an address limit waits for one store timeout at most, not
 * two. Every check counts the request, whichever of them refuses it.
 */
async function runOnStore(
  limits: ResolvedLimits,
  checks: Check[]
): Promise<Verdict> {
  const results = await Promise.all(
    checks.map(async (check) => {
      let identifier: string
      try {
        identifier =
          check.kind === "ip" ? hashAddress(check.subject) : check.subject
      } catch {
        throw new StoreUnavailableError("error")
      }
      return checkStore({
        group: limits.group,
        scope: limits.scope,
        kind: check.kind,
        identifier,
        limit: check.limit,
      })
    })
  )
  const denied = results.filter((r) => !r.success)
  if (denied.length === 0) return { allowed: true, retryAfterSeconds: 0 }
  return {
    allowed: false,
    retryAfterSeconds: Math.max(...denied.map((r) => r.retryAfterSeconds)),
  }
}

/**
 * Same rule as the store: every check counts the request, and the longest wait
 * among the refusing limits is reported, so a retry after it is not refused
 * again by the longer limit.
 */
function runOnFallback(limits: ResolvedLimits, checks: Check[]): Verdict {
  const results = checks.map((check) =>
    checkFallback(
      limits.group,
      limits.scope,
      check.kind,
      check.subject,
      check.limit
    )
  )
  const denied = results.filter((r) => !r.allowed)
  if (denied.length === 0) return { allowed: true, retryAfterSeconds: 0 }
  return {
    allowed: false,
    retryAfterSeconds: Math.max(...denied.map((r) => r.retryAfterSeconds)),
  }
}

/**
 * Check and count one request against a rate-limit group.
 *
 * Returns null when the request may proceed, otherwise the response to return
 * (429 over the limit, 503 on a fail-closed route when the store is down, 400
 * for an anonymous request with no determinable client address).
 *
 * With ENABLE_SHARED_RATE_LIMIT off, every route uses the per-instance
 * limiter and no route fails closed. With it on, a store failure (thrown
 * error, timeout, malformed result, missing settings) falls back to the
 * per-instance limiter, or returns 503 when `failClosed` is set.
 */
export async function enforceRateLimit(
  request: Request,
  options: RateLimitOptions
): Promise<Response | null> {
  const limits = resolveLimits(options)
  const address = getClientAddress(request.headers)
  const checks = planChecks(limits, options.userId, address)
  if (!checks) return noAddressResponse()

  let verdict: Verdict
  if (!hasStoreFlag()) {
    verdict = runOnFallback(limits, checks)
  } else {
    try {
      verdict = await runOnStore(limits, checks)
    } catch (error) {
      const reason =
        error instanceof StoreUnavailableError ? error.reason : "error"
      reportStoreFailure(limits, reason)
      if (options.failClosed) return unavailableResponse(options.scope)
      verdict = runOnFallback(limits, checks)
    }
  }

  return verdict.allowed ? null : limitedResponse(verdict.retryAfterSeconds)
}
