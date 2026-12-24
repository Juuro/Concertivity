import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth, getSession } from "@/lib/auth"
import { headers } from "next/headers"
import { prisma } from "@/lib/prisma"
import { pagingQuery } from "@/lib/validations/fields"
import { parseQuery } from "@/lib/validations/request"

export async function GET(request: NextRequest) {
  const session = await getSession(await headers())

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const searchParams = request.nextUrl.searchParams
  const paging = parseQuery(searchParams, pagingQuery(50, 100))
  if (!paging.ok) return paging.response
  const { limit, offset } = paging.data

  try {
    const [concerts, total] = await Promise.all([
      prisma.concert.findMany({
        where: {
          normalizedCity: null,
        },
        select: {
          id: true,
          venue: true,
          latitude: true,
          longitude: true,
          date: true,
          createdAt: true,
          createdBy: {
            select: { name: true, email: true },
          },
        },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.concert.count({
        where: {
          normalizedCity: null,
        },
      }),
    ])

    return NextResponse.json({
      concerts: concerts.map((concert) => ({
        id: concert.id,
        venue: concert.venue,
        latitude: concert.latitude,
        longitude: concert.longitude,
        date: concert.date,
        createdAt: concert.createdAt,
        user: concert.createdBy?.name || concert.createdBy?.email || "Unknown",
      })),
      total,
      limit,
      offset,
    })
  } catch (error) {
    Sentry.captureException(error)
    console.error("Error fetching concerts without city:", error)
    return NextResponse.json(
      { error: "Failed to fetch concerts" },
      { status: 500 }
    )
  }
}
