import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { requireActiveSession } from "@/lib/active-session"
import { auth } from "@/lib/auth"
import { InvalidConcertReferenceError } from "@/lib/concerts/errors"
import { revalidateConcertCaches } from "@/lib/concerts/revalidate"
import { headers } from "next/headers"
import type { UpdateConcertInput } from "@/lib/concerts/types"
import { getConcertById } from "@/lib/concerts/read"
import { updateConcert } from "@/lib/concerts/mutations/update"
import { deleteConcert } from "@/lib/concerts/mutations/delete"
import { getOrCreateFestival } from "@/lib/festivals"
import { enforceRateLimit } from "@/lib/rate-limit"
import { assertConcertReferencesExist } from "@/lib/concerts/validateReferences"
import {
  concertIdSchema,
  updateConcertSchema,
} from "@/lib/validations/concerts"
import { parseBody } from "@/lib/validations/request"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const limited = await enforceRateLimit(request, {
    group: "mutation",
    userId: session.user.id,
  })
  if (limited) return limited

  const parsedId = concertIdSchema.safeParse((await params).id)

  // An invalid id answers like an unknown one.
  const concert = parsedId.success
    ? await getConcertById(parsedId.data, session.user.id)
    : null

  if (!concert) {
    return NextResponse.json({ error: "Concert not found" }, { status: 404 })
  }

  return NextResponse.json(concert)
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller

  const limited = await enforceRateLimit(request, {
    group: "mutation",
    userId: session.user.id,
  })
  if (limited) return limited

  const parsedId = concertIdSchema.safeParse((await params).id)
  if (!parsedId.success) {
    return NextResponse.json(
      { error: "Concert not found or not authorized" },
      { status: 404 }
    )
  }

  const parsed = await parseBody(request, updateConcertSchema)
  if (!parsed.ok) return parsed.response

  try {
    const {
      date,
      latitude,
      longitude,
      venue,
      isFestival,
      festivalId,
      festivalName,
      cost,
      bandIds,
    } = parsed.data

    await assertConcertReferencesExist({ bandIds, festivalId })

    // Resolve festival: use provided ID, create from name, or clear
    let resolvedFestivalId: string | null | undefined = festivalId
    if (isFestival && festivalName && !festivalId) {
      const festival = await getOrCreateFestival(festivalName)
      resolvedFestivalId = festival.id
    } else if (isFestival === false) {
      resolvedFestivalId = null
    }

    const input: UpdateConcertInput = {
      date,
      latitude,
      longitude,
      venue,
      isFestival,
      festivalId: resolvedFestivalId,
      cost,
      bandIds,
    }

    const concert = await updateConcert(parsedId.data, session.user.id, input)

    if (!concert) {
      return NextResponse.json(
        { error: "Concert not found or not authorized" },
        { status: 404 }
      )
    }

    revalidateConcertCaches(session.user.id)

    return NextResponse.json(concert)
  } catch (error) {
    if (error instanceof InvalidConcertReferenceError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    Sentry.captureException(error)
    console.error("Error updating concert:", error)
    return NextResponse.json(
      { error: "Failed to update concert" },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller

  const limited = await enforceRateLimit(request, {
    group: "mutation",
    userId: session.user.id,
  })
  if (limited) return limited

  const parsedId = concertIdSchema.safeParse((await params).id)
  if (!parsedId.success) {
    return NextResponse.json(
      { error: "Concert not found or not authorized" },
      { status: 404 }
    )
  }

  const deleteResult = await deleteConcert(parsedId.data, session.user.id)

  if (!deleteResult.removedAttendance) {
    return NextResponse.json(
      { error: "Concert not found or not authorized" },
      { status: 404 }
    )
  }

  revalidateConcertCaches(session.user.id)

  return NextResponse.json({
    success: true,
    deletedConcert: deleteResult.deletedConcert,
  })
}
