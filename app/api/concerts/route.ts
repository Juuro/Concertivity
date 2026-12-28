import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { requireActiveSession } from "@/lib/active-session"
import { getSession } from "@/lib/auth"
import { isBanActive } from "@/lib/ban"
import { headers } from "next/headers"
import { createConcert } from "@/lib/concerts/mutations/create"
import { revalidateConcertCaches } from "@/lib/concerts/revalidate"
import {
  ConcertAlreadyExistsError,
  InvalidConcertReferenceError,
} from "@/lib/concerts/errors"
import { getConcertsPaginated } from "@/lib/concerts/pagination"
import { applyPublicProfilePrivacy } from "@/lib/concerts/public-privacy"
import type { CreateConcertInput, ConcertFilters } from "@/lib/concerts/types"
import { getOrCreateFestival } from "@/lib/festivals"
import { prisma } from "@/lib/prisma"
import { enforceRateLimit } from "@/lib/rate-limit"
import { assertConcertReferencesExist } from "@/lib/concerts/validateReferences"
import { createConcertSchema } from "@/lib/validations/concerts"
import { textSchema } from "@/lib/validations/fields"
import { concertFiltersQuery } from "@/lib/validations/lists"
import { parseBody, parseQuery } from "@/lib/validations/request"

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

const targetParamSchema = textSchema.trim().min(1).max(100).optional()

function parseLimit(raw: string | null): number {
  const parsed = parseInt(raw ?? "", 10)
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT
  return Math.min(Math.max(parsed, 1), MAX_LIMIT)
}

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, { group: "public-read" })
  if (limited) return limited

  const searchParams = request.nextUrl.searchParams
  const limit = parseLimit(searchParams.get("limit"))

  const parsed = parseQuery(searchParams, concertFiltersQuery)
  if (!parsed.ok) return parsed.response
  const { cursor, year, bandSlug, city } = parsed.data
  const direction = parsed.data.direction ?? "forward"

  // Extract filter parameters
  const userOnly = searchParams.get("userOnly") === "true"

  const usernameResult = targetParamSchema.safeParse(
    searchParams.get("username") ?? undefined
  )
  const userIdResult = targetParamSchema.safeParse(
    searchParams.get("userId") ?? undefined
  )
  if (!usernameResult.success || !userIdResult.success) {
    return NextResponse.json({ error: "Invalid parameters" }, { status: 400 })
  }
  const username = usernameResult.data
  const userId = userIdResult.data

  // Build filters object
  const filters: ConcertFilters = {}

  // Resolve exactly one target user. Precedence: userOnly > username > userId.
  // Privacy settings always belong to the user whose concerts are returned.
  let privacy: { hideLocation: boolean; hideCost: boolean } | null = null

  if (userOnly) {
    const session = await getSession(await headers())

    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    filters.userId = session.user.id
  } else if (username || userId) {
    const target = await prisma.user.findUnique({
      where: username ? { username } : { id: userId },
      select: {
        id: true,
        isPublic: true,
        hideLocationPublic: true,
        hideCostPublic: true,
        banned: true,
        banExpires: true,
      },
    })

    // Lookup failures degrade to an anonymous viewer instead of a 500.
    const session = await getSession(await headers())
    const isOwner = !!target && session?.user.id === target.id

    // Same answer for missing and non-public users (no account enumeration).
    if (!target || (!isOwner && (!target.isPublic || isBanActive(target)))) {
      return NextResponse.json(
        { error: "User not found or not public" },
        { status: 404 }
      )
    }

    filters.userId = target.id
    if (!isOwner) {
      filters.isPublic = true
      privacy = {
        hideLocation: target.hideLocationPublic,
        hideCost: target.hideCostPublic,
      }
    }
  } else {
    // No target user: an unscoped listing would expose concerts of non-public
    // users. No consumer needs it, so require an explicit target.
    return NextResponse.json(
      { error: "A target user is required" },
      { status: 400 }
    )
  }

  // Handle bandSlug filter
  if (bandSlug) {
    filters.bandSlug = bandSlug
  }

  // With hidden location, city and year filters would let a viewer probe the
  // blanked city and upcoming dates (e.g. looping over cities). Ignore them.
  const locationHidden = privacy?.hideLocation === true

  // Handle year filter
  if (year && !locationHidden) {
    filters.year = year
  }

  // Handle city filter
  if (city && !locationHidden) {
    filters.city = city
  }

  // Fetch paginated results with filters
  const result = await getConcertsPaginated(cursor, limit, direction, filters)

  // Another user's concerts: strip hidden data (single shared rule for every path)
  if (privacy) {
    result.items = applyPublicProfilePrivacy(result.items, privacy)
  }

  return NextResponse.json(result)
}

export async function POST(request: NextRequest) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller

  const limited = await enforceRateLimit(request, {
    group: "mutation",
    userId: session.user.id,
  })
  if (limited) return limited

  const parsed = await parseBody(request, createConcertSchema)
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

    // Resolve festival: use provided ID or create from name
    let resolvedFestivalId = festivalId
    if (isFestival && festivalName && !festivalId) {
      const festival = await getOrCreateFestival(
        festivalName,
        undefined,
        session.user.id
      )
      resolvedFestivalId = festival.id
    }

    const input: CreateConcertInput = {
      userId: session.user.id,
      date,
      latitude,
      longitude,
      venue,
      isFestival,
      festivalId: resolvedFestivalId,
      cost,
      bandIds,
    }

    const concert = await createConcert(input)

    // Revalidate statistics and user counts cache
    revalidateConcertCaches(session.user.id)

    return NextResponse.json(concert, { status: 201 })
  } catch (error) {
    if (error instanceof InvalidConcertReferenceError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    if (error instanceof ConcertAlreadyExistsError) {
      return NextResponse.json(
        {
          error:
            "This concert is already in your list. Do you want to edit it?",
          concertId: error.concertId,
          editPath: `/concerts/edit/${error.concertId}`,
        },
        { status: 409 }
      )
    }
    Sentry.captureException(error)
    console.error("Error creating concert:", error)
    return NextResponse.json(
      { error: "Failed to create concert" },
      { status: 500 }
    )
  }
}
