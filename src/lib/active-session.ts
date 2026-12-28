import * as Sentry from "@sentry/nextjs"
import { NextResponse } from "next/server"
import { getSession, type Session } from "@/lib/auth"
import { checkUserBan } from "@/lib/ban"

export type SessionResult<S> =
  | { ok: true; session: S }
  | { ok: false; response: NextResponse<{ error: string }> }

function refuse(status: number, error: string): SessionResult<never> {
  return { ok: false, response: NextResponse.json({ error }, { status }) }
}

/**
 * Reads the session and refuses callers with an active ban (403). The ban comes
 * from the database, because the session object can be up to 5 minutes old. If it
 * cannot be read, the request fails (500). Anonymous callers get `null`.
 *
 * See docs/adr/0007-ban-check-on-changing-api-routes.md.
 */
export async function readActiveSession(
  headers: Headers
): Promise<SessionResult<Session | null>> {
  const session = await getSession(headers)
  if (!session?.user) return { ok: true, session: null }

  // In an impersonated session the admin acts, so their ban counts too.
  const { impersonatedBy } = (session.session ?? {}) as {
    impersonatedBy?: string | null
  }
  const actorIds = [
    session.user.id,
    ...(impersonatedBy ? [impersonatedBy] : []),
  ]

  try {
    const bans = await Promise.all(actorIds.map((id) => checkUserBan(id)))
    if (bans.some((ban) => ban.banned)) {
      return refuse(403, "Your account has been suspended")
    }
  } catch (error) {
    Sentry.captureException(error)
    return refuse(500, "Internal server error")
  }

  return { ok: true, session }
}

/**
 * Like `readActiveSession`, but also refuses anonymous callers (401). Every API
 * route that changes data for a signed-in caller gets its session from here.
 */
export async function requireActiveSession(
  headers: Headers
): Promise<SessionResult<Session>> {
  const result = await readActiveSession(headers)
  if (!result.ok) return result
  if (!result.session) return refuse(401, "Unauthorized")
  return { ok: true, session: result.session }
}
