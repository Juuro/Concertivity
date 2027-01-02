import * as Sentry from "@sentry/nextjs"
import { NextResponse } from "next/server"
import { requireActiveSession } from "@/lib/active-session"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { deleteUserAndConcerts } from "@/lib/concerts/mutations/delete-account"
import { revalidateConcertCaches } from "@/lib/concerts/revalidate"
import {
  erasePaddleDataForUser,
  PaddleCancelFailedError,
} from "@/lib/paddle/gdpr"
import { enforceRateLimit } from "@/lib/rate-limit"

export async function DELETE(request: Request) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller

  const limited = await enforceRateLimit(request, {
    group: "mutation",
    userId: session.user.id,
  })
  if (limited) return limited

  const userId = session.user.id

  try {
    await erasePaddleDataForUser(userId)

    // Delete the user record and, in the same transaction, the concerts that
    // nobody else attends. Cascades handle sessions, accounts, and
    // userConcerts automatically (onDelete: Cascade). AdminActivity rows now
    // use onDelete SetNull on userId so Paddle erasure audits are preserved.
    // Concert.createdById / updatedById and Band / Festival audit fields use
    // onDelete: SetNull, so concerts with other attendees, bands and festivals
    // are preserved.
    // AppFeedback rows use onDelete: SetNull and stay for audit purposes.
    await deleteUserAndConcerts(userId)
    revalidateConcertCaches(userId)

    // Sign the user out by revoking the current session token.
    // After the user record is gone the session cookie is invalid anyway,
    // but this ensures the response clears the cookie on the client side.
    try {
      await auth.api.signOut({ headers: await headers() })
    } catch {
      // Ignore sign-out errors – the user is already deleted.
    }

    return NextResponse.json(
      { message: "Your account and all associated data have been deleted." },
      { status: 200 }
    )
  } catch (error) {
    if (error instanceof PaddleCancelFailedError) {
      // Nothing was deleted: the subscription could not be cancelled, so the
      // account stays until the user retries.
      Sentry.captureException(error)
      return NextResponse.json(
        {
          error:
            "Your subscription could not be cancelled right now, so your account was not deleted. Please try again shortly.",
        },
        { status: 502 }
      )
    }
    Sentry.captureException(error)
    console.error("Error deleting user account:", error)
    return NextResponse.json(
      { error: "Failed to delete account. Please try again." },
      { status: 500 }
    )
  }
}
