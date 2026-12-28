import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { requireActiveSession } from "@/lib/active-session"
import { getSession } from "@/lib/auth"
import { headers } from "next/headers"
import { prisma } from "@/lib/prisma"
import { idSchema } from "@/lib/validations/fields"
import { feedbackTriagePatchSchema } from "@/lib/feedback/triage-schema"

interface RouteParams {
  params: Promise<{ id: string }>
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  const session = await getSession(await headers())
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  try {
    const [feedback, owners] = await Promise.all([
      prisma.appFeedback.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, email: true, name: true } },
          owner: { select: { id: true, email: true, name: true } },
        },
      }),
      prisma.user.findMany({
        where: { role: "admin" },
        select: { id: true, name: true, email: true },
        orderBy: { createdAt: "asc" },
      }),
    ])

    if (!feedback) {
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }

    return NextResponse.json({ feedback, owners })
  } catch (error) {
    Sentry.captureException(error)
    return NextResponse.json(
      { error: "Failed to fetch feedback detail" },
      { status: 500 }
    )
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await params
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const parsed = feedbackTriagePatchSchema.safeParse(payload)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 })
  }

  try {
    const existing = await prisma.appFeedback.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "Not found" }, { status: 404 })
    }

    const requestedStatus = parsed.data.triageStatus
    const nextStatus = requestedStatus ?? existing.triageStatus
    const shouldSetTriagedAt =
      !existing.triagedAt && nextStatus !== "NEW" && nextStatus !== "DISCARDED"

    const wasClosed =
      existing.triageStatus === "DONE" || existing.triageStatus === "DISCARDED"
    const willBeClosed = nextStatus === "DONE" || nextStatus === "DISCARDED"
    const isExplicitStatusChange =
      requestedStatus !== undefined && requestedStatus !== existing.triageStatus
    const transitionedIntoClosed =
      isExplicitStatusChange && !wasClosed && willBeClosed
    const transitionedOutOfClosed =
      isExplicitStatusChange && wasClosed && !willBeClosed

    // Only update closedAt on explicit status transitions:
    // - Set to now when transitioning INTO a closed state
    // - Preserve existing closedAt when already in a closed state
    // - Clear to null only when explicitly transitioning OUT of a closed state
    const nextClosedAt = transitionedIntoClosed
      ? new Date()
      : willBeClosed
        ? (existing.closedAt ?? new Date())
        : transitionedOutOfClosed
          ? null
          : existing.closedAt

    const updated = await prisma.$transaction(async (tx) => {
      const updatedFeedback = await tx.appFeedback.update({
        where: { id },
        data: {
          ...parsed.data,
          triagedAt: shouldSetTriagedAt ? new Date() : existing.triagedAt,
          closedAt: nextClosedAt,
        },
        include: {
          user: { select: { id: true, email: true, name: true } },
          owner: { select: { id: true, email: true, name: true } },
        },
      })

      await tx.adminActivity.create({
        data: {
          userId: session.user.id,
          action: "feedback_triage_update",
          targetType: "feedback",
          targetId: id,
          details: {
            fromStatus: existing.triageStatus,
            toStatus: updatedFeedback.triageStatus,
            priority: updatedFeedback.priority,
            ownerUserId: updatedFeedback.ownerUserId,
          },
        },
      })

      return updatedFeedback
    })

    return NextResponse.json({ feedback: updated })
  } catch (error) {
    Sentry.captureException(error)
    return NextResponse.json(
      { error: "Failed to update feedback" },
      { status: 500 }
    )
  }
}
