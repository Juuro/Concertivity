import { checkUserBan, type BanStatus } from "@/lib/ban"

/**
 * Reads the ban that applies to a session: that of its user or, in an
 * impersonated session, that of the admin who acts as them.
 */
export async function checkSessionBan(session: {
  userId: string
  impersonatedBy?: unknown
}): Promise<BanStatus> {
  const { userId, impersonatedBy } = session
  const actorIds =
    typeof impersonatedBy === "string" && impersonatedBy
      ? [userId, impersonatedBy]
      : [userId]

  const bans = await Promise.all(actorIds.map((id) => checkUserBan(id)))
  return bans.find((ban) => ban.banned) ?? { banned: false }
}

/** The ids that `checkSessionBan` needs, from a session object. */
export function sessionActors(session: {
  user: { id: string }
  session?: object
}): { userId: string; impersonatedBy?: unknown } {
  const { impersonatedBy } = (session.session ?? {}) as {
    impersonatedBy?: unknown
  }
  return { userId: session.user.id, impersonatedBy }
}
