import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { auth, getSession } from "@/lib/auth"
import { isBanActive } from "@/lib/ban"
import { headers } from "next/headers"
import { createConcert } from "@/lib/concerts/mutations/create"
import { revalidateConcertCaches } from "@/lib/concerts/revalidate"
import { ConcertAlreadyExistsError } from "@/lib/concerts/errors"
import { getConcertsPaginated } from "@/lib/concerts/pagination"
import { applyPublicProfilePrivacy } from "@/lib/concerts/public-privacy"
import type { CreateConcertInput, ConcertFilters } from "@/lib/concerts/types"
import { getOrCreateFestival } from "@/lib/festivals"
import { prisma } from "@/lib/prisma"
import { enforceRateLimit } from "@/lib/rate-limit"

const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

const targetParamSchema = z.string().trim().min(1).max(100).optional()

function parseLimit(raw: string | null): number {
  const parsed = parseInt(raw ?? "", 10)
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT
  return Math.min(Math.max(parsed, 1), MAX_LIMIT)
}

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, { group: "public-read" })
  if (limited) return limited

  const searchParams = request.nextUrl.searchParams
  const cursor = searchParams.get("cursor") ?? undefined
  const limit = parseLimit(searchParams.get("limit"))
  const direction = (searchParams.get("direction") || "forward") as
    | "forward"
    | "backward"

  // Extract filter parameters
  const userOnly = searchParams.get("userOnly") === "true"
  const bandSlug = searchParams.get("bandSlug") ?? undefined
  const yearParam = searchParams.get("year")
  const year = yearParam ? parseInt(yearParam, 10) : undefined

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
  const city = searchParams.get("city") ?? undefined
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

  try {
    const body = await request.json()

    // Validate required fields
    if (!body.venue || !body.latitude || !body.longitude) {
      return NextResponse.json(
        { error: "Venue, latitude, and longitude are required" },
        { status: 400 }
      )
    }

    // Resolve festival: use provided ID or create from name
    let resolvedFestivalId = body.festivalId
    if (body.isFestival && body.festivalName && !body.festivalId) {
      const festival = await getOrCreateFestival(
        body.festivalName,
        undefined,
        session.user.id
      )
      resolvedFestivalId = festival.id
    }

    const input: CreateConcertInput = {
      userId: session.user.id,
      date: new Date(body.date),
      latitude: body.latitude,
      longitude: body.longitude,
      venue: body.venue,
      isFestival: body.isFestival || false,
      festivalId: resolvedFestivalId,
      cost:
        body.cost !== undefined && body.cost !== null && body.cost !== ""
          ? parseFloat(body.cost)
          : undefined,
      bandIds: body.bandIds || [],
    }

    const concert = await createConcert(input)

    // Revalidate statistics and user counts cache
    revalidateConcertCaches(session.user.id)

    return NextResponse.json(concert, { status: 201 })
  } catch (error) {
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
