import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { createBand, enrichBandData, type CreateBandInput } from "@/lib/bands"
import { slugify } from "@/utils/helpers"
import { prisma } from "@/lib/prisma"
import { enforceRateLimit } from "@/lib/rate-limit"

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

  let slug = ""
  let name = ""

  try {
    const body = await request.json()

    if (!body.name) {
      return NextResponse.json(
        { error: "Band name is required" },
        { status: 400 }
      )
    }

    name = String(body.name).trim()

    // Generate slug from name if not provided
    slug = body.slug || slugify(body.name)

    const input: CreateBandInput = {
      name: body.name,
      slug,
      websiteUrl: body.websiteUrl,
      lastfmUrl: body.lastfmUrl,
      genres: body.genres,
      bio: body.bio,
      createdById: session.user.id,
    }

    const band = await createBand(input)

    // Fire-and-forget enrichment (Last.fm metadata + MusicBrainz/Wikimedia image)
    enrichBandData(band.id, band.name)

    return NextResponse.json(band, { status: 201 })
  } catch (error: any) {
    Sentry.captureException(error)
    console.error("Error creating band:", error)

    // Handle unique constraint violation
    if (error.code === "P2002") {
      // Lets the caller use the existing band instead. Different names can
      // share a slug (or slugify to ""), so only a matching name counts.
      const existing = slug
        ? await prisma.band
            .findUnique({
              where: { slug },
              select: { id: true, name: true, slug: true },
            })
            .catch(() => null)
        : null
      const band =
        existing?.name.toLowerCase() === name.toLowerCase() ? existing : null
      return NextResponse.json(
        { error: "A band with this name/slug already exists", band },
        { status: 409 }
      )
    }

    return NextResponse.json(
      { error: "Failed to create band" },
      { status: 500 }
    )
  }
}
