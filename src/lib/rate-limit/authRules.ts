/**
 * Which sign-in system requests are limited by this app (spec 009).
 *
 * These paths are counted by `enforceRateLimit()` in the auth route, so Better
 * Auth's own limiter is switched off for exactly the same paths
 * (`betterAuthCustomRules`). Keep both derived from this one list: a path that
 * is switched off there but not counted here would have no limit at all.
 */
import type { RateLimitOptions } from "@/lib/rate-limit/groups"

const AUTH_BASE_PATH = "/api/auth"

/** Sign-in, sign-up, password reset submit: 10 per minute per address. */
const ATTEMPT: RateLimitOptions = { group: "auth" }

/** Actions that only send e-mail: 3 per minute per address, each. */
function emailAction(scope: string): RateLimitOptions {
  return { group: "auth", scope, ip: { max: 3, window: "60 s" } }
}

interface AuthRule {
  /** Better Auth path; a trailing `/*` covers every sub-path. */
  path: string
  options: RateLimitOptions
}

const AUTH_RULES: AuthRule[] = [
  { path: "/sign-in/*", options: ATTEMPT },
  { path: "/sign-up/*", options: ATTEMPT },
  { path: "/reset-password", options: ATTEMPT },
  {
    path: "/request-password-reset",
    options: emailAction("reset-request"),
  },
  {
    path: "/send-verification-email",
    options: emailAction("verification-email"),
  },
]

export const betterAuthCustomRules: Record<string, false> = Object.fromEntries(
  AUTH_RULES.map((rule) => [rule.path, false])
)

/** The limit for a request path such as `/api/auth/sign-in/email`, or null. */
export function authLimitFor(pathname: string): RateLimitOptions | null {
  const normalized = pathname.replace(/\/{2,}/g, "/").replace(/\/+$/, "")
  if (!normalized.startsWith(`${AUTH_BASE_PATH}/`)) return null
  const path = normalized.slice(AUTH_BASE_PATH.length)

  const match = AUTH_RULES.find((rule) =>
    rule.path.endsWith("/*")
      ? path.startsWith(rule.path.slice(0, -1))
      : path === rule.path
  )
  return match?.options ?? null
}
