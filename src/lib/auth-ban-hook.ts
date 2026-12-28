import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api"
import { checkUserBan } from "@/lib/ban"
import { checkSessionBan, sessionActors } from "@/lib/session-ban"

const STOP_IMPERSONATING = "/admin/stop-impersonating"

// These accept the cached session and then issue it again with a new cache, so
// a deleted session could be kept alive by calling them every few minutes.
const RENEWING_PATHS = ["/update-user", "/update-session"]

const suspended = () =>
  new APIError("FORBIDDEN", { message: "Your account has been suspended" })

/**
 * Refuses banned callers on those of Better Auth's own routes that would let
 * them undo or outlast a ban: the admin routes, which check only the session and
 * the role, and the routes that renew the cached session. Both the session and
 * the ban are read from the database, and nobody gets in without a session.
 *
 * On admin routes only the ban of the acting admin counts. To stop
 * impersonating, a cached session is enough: when the impersonated user is
 * banned, that session is deleted, and the admin still has to get back to their
 * own.
 */
export const refuseBannedCaller = createAuthMiddleware(async (ctx) => {
  const path = ctx.path ?? ""
  const isAdminPath = path.startsWith("/admin/")
  if (!isAdminPath && !RENEWING_PATHS.includes(path)) return

  const session = await getSessionFromCtx(ctx, {
    disableCookieCache: path !== STOP_IMPERSONATING,
  })
  if (!session) throw new APIError("UNAUTHORIZED")

  const actors = sessionActors(session)
  const ban = isAdminPath
    ? await checkUserBan(
        typeof actors.impersonatedBy === "string" && actors.impersonatedBy
          ? actors.impersonatedBy
          : actors.userId
      )
    : await checkSessionBan(actors)
  if (ban.banned) throw suspended()
})

/** Refuses a new session for a banned user, or for a banned admin acting as one. */
export async function refuseBannedSession(session: {
  userId: string
  impersonatedBy?: unknown
}): Promise<void> {
  const ban = await checkSessionBan(session)
  if (ban.banned) throw suspended()
}
