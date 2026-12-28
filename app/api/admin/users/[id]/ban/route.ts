import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { requireActiveSession } from "@/lib/active-session"
import { banUser, isBanActive } from "@/lib/ban"
import { cancelSubscriptionForBan } from "@/lib/paddle/ban"
import { headers } from "next/headers"
import { prisma } from "@/lib/prisma"
import { banUserSchema } from "@/lib/validations/ban"
import { idSchema } from "@/lib/validations/fields"
import { parseBody } from "@/lib/validations/request"

/** Tells admins to cancel by hand. The ban is already saved, so never throws. */
async function recordFailedCancellation(
  adminId: string,
  user: { id: string; name: string | null; email: string },
  paddleSubscriptionId: string | null
) {
  try {
    await prisma.adminActivity.create({
      data: {
        userId: adminId,
        action: "user_ban_subscription_cancel_failed",
        targetType: "user",
        targetId: user.id,
        details: { userName: user.name || user.email, paddleSubscriptionId },
      },
    })
  } catch (error) {
    Sentry.captureException(error)
  }
}

// POST - Ban a user
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller

  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params

  // Prevent self-ban
  if (id === session.user.id) {
    return NextResponse.json({ error: "Cannot ban yourself" }, { status: 400 })
  }

  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "User not found" }, { status: 404 })
  }

  // Stored as plain text; output escaping is React's job. Stripping tags with
  // a regex is bypassable and gives a false sense of safety.
  const parsed = await parseBody(request, banUserSchema, { allowEmpty: true })
  if (!parsed.ok) return parsed.response
  const { reason, expiresAt: banExpires } = parsed.data

  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        banned: true,
        banExpires: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const saved =
      !isBanActive(user) &&
      (await banUser({
        adminId: session.user.id,
        user,
        reason,
        expiresAt: banExpires,
      }))
    if (!saved) {
      return NextResponse.json(
        { error: "User is already banned" },
        { status: 400 }
      )
    }

    // After the commit: a Paddle outage must not stop or undo the ban.
    const cancellation = await cancelSubscriptionForBan(user.id, banExpires)
    if (cancellation.outcome === "failed") {
      await recordFailedCancellation(
        session.user.id,
        user,
        cancellation.paddleSubscriptionId
      )
    }

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        banned: true,
        banReason: reason,
        banExpires,
      },
      subscriptionCancellation: cancellation.outcome,
    })
  } catch (error) {
    Sentry.captureException(error)
    console.error("Error banning user:", error)
    return NextResponse.json({ error: "Failed to ban user" }, { status: 500 })
  }
}

// DELETE - Unban a user
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller

  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params

  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "User not found" }, { status: 404 })
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        banned: true,
        banReason: true,
        banExpires: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    if (!user.banned) {
      return NextResponse.json({ error: "User is not banned" }, { status: 400 })
    }

    // Update user and log activity. The filter names the ban that was read, so
    // that a newer one is not lifted by mistake.
    const lifted = await prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: {
          id,
          banned: true,
          banReason: user.banReason,
          banExpires: user.banExpires,
        },
        data: {
          banned: false,
          banReason: null,
          banExpires: null,
        },
      })
      if (count === 0) return false

      await tx.adminActivity.create({
        data: {
          userId: session.user.id,
          action: "user_unban",
          targetType: "user",
          targetId: id,
          details: {
            userName: user.name || user.email,
            previousReason: user.banReason,
          },
        },
      })
      return true
    })
    if (!lifted) {
      return NextResponse.json(
        { error: "The ban has changed. Reload and try again." },
        { status: 409 }
      )
    }

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        banned: false,
      },
    })
  } catch (error) {
    Sentry.captureException(error)
    console.error("Error unbanning user:", error)
    return NextResponse.json({ error: "Failed to unban user" }, { status: 500 })
  }
}
