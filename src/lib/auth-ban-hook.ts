import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api"
import { checkUserBan } from "@/lib/ban"

/**
 * Refuses banned callers on Better Auth's admin routes. Those check only the
 * session and the role, so a banned admin with a session could lift their own
 * ban. The ban is read from the database, and nobody gets in without a session.
 *
 * In an impersonated session the admin acts, so only their ban counts: they can
 * still stop impersonating a user who has been banned.
 */
export const refuseBannedAdmin = createAuthMiddleware(async (ctx) => {
  if (!ctx.path?.startsWith("/admin/")) return

  const session = await getSessionFromCtx(ctx, { disableCookieCache: true })
  if (!session) throw new APIError("UNAUTHORIZED")

  const { impersonatedBy } = session.session as {
    impersonatedBy?: string | null
  }
  const ban = await checkUserBan(impersonatedBy ?? session.user.id)
  if (ban.banned) {
    throw new APIError("FORBIDDEN", {
      message: "Your account has been suspended",
    })
  }
})
