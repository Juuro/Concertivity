/**
 * Rate-limit groups and per-route overrides (ADR 0004, spec 008).
 *
 * A group names a class of endpoints and carries its default limits. A route
 * may override a limit to keep the limit it had before moving to the shared
 * helper; an override needs a `scope` so its counters do not mix with other
 * routes in the same group.
 */

export type RateLimitGroupName =
  | "external-cost"
  | "public-read"
  | "mutation"
  | "auth"
  | "feedback"

/** Window length as accepted by the store library. */
export type RateLimitWindow = "60 s" | "15 m"

export interface RateLimit {
  max: number
  window: RateLimitWindow
}

export interface RateLimitOptions {
  group: RateLimitGroupName
  /** Session user id; omit for anonymous callers. */
  userId?: string
  /** Counter namespace; required when any limit is overridden. */
  scope?: string
  /** Replace the group's per-user limit for this route; null removes it. */
  user?: RateLimit | null
  /** Replace the group's per-address limit for this route; null removes it. */
  ip?: RateLimit | null
  /**
   * "user" (default): a signed-in caller is limited by the user limit only.
   * "both": a signed-in caller is also checked against the address limit.
   */
  signedIn?: "user" | "both"
  /** Refuse with 503 instead of using the in-memory fallback when the store fails. */
  failClosed?: boolean
}

interface GroupConfig {
  user: RateLimit | null
  ip: RateLimit | null
}

export const GROUPS: Record<RateLimitGroupName, GroupConfig> = {
  "external-cost": {
    user: { max: 20, window: "60 s" },
    ip: { max: 30, window: "60 s" },
  },
  "public-read": { user: null, ip: { max: 60, window: "60 s" } },
  mutation: {
    user: { max: 60, window: "60 s" },
    ip: { max: 120, window: "60 s" },
  },
  auth: { user: null, ip: { max: 10, window: "60 s" } },
  feedback: { user: null, ip: { max: 12, window: "15 m" } },
}

export interface ResolvedLimits {
  group: RateLimitGroupName
  /** Counter namespace, undefined when the route uses the group defaults. */
  scope: string | undefined
  user: RateLimit | null
  ip: RateLimit | null
  signedIn: "user" | "both"
}

const WINDOW_SECONDS: Record<RateLimitWindow, number> = {
  "60 s": 60,
  "15 m": 900,
}

/** Window length in whole seconds; also the wait sent to a limited caller. */
export function windowSeconds(window: RateLimitWindow): number {
  return WINDOW_SECONDS[window]
}

/** Merge a route's overrides over its group and validate the result. */
export function resolveLimits(options: RateLimitOptions): ResolvedLimits {
  const base = GROUPS[options.group]
  if (!base) {
    throw new Error(`Unknown rate-limit group: ${String(options.group)}`)
  }

  const overridesUser = options.user !== undefined
  const overridesIp = options.ip !== undefined
  if ((overridesUser || overridesIp) && !options.scope) {
    throw new Error(
      `Rate-limit group "${options.group}" overrides a limit without a scope`
    )
  }

  const user = overridesUser ? (options.user ?? null) : base.user
  const ip = overridesIp ? (options.ip ?? null) : base.ip
  if (!user && !ip) {
    throw new Error(
      `Rate-limit group "${options.group}" resolves to no limits at all`
    )
  }

  return {
    group: options.group,
    scope: options.scope,
    user,
    ip,
    signedIn: options.signedIn ?? "user",
  }
}
