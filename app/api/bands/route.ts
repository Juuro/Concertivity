import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { createBand, enrichBandData, type CreateBandInput } from "@/lib/bands"
import { slugify } from "@/utils/helpers"
import { prisma } from "@/lib/prisma"
import { enforceRateLimit } from "@/lib/rate-limit"
import { createBandSchema } from "@/lib/validations/bands"
import { parseBody } from "@/lib/validations/request"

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

  const parsed = await parseBody(request, createBandSchema)
  if (!parsed.ok) return parsed.response
  const { name, websiteUrl, lastfmUrl, genres, bio } = parsed.data

  // Generate slug from name if not provided
  const slug = parsed.data.slug || slugify(name)

  try {
    const input: CreateBandInput = {
      name,
      slug,
      websiteUrl: websiteUrl ?? undefined,
      lastfmUrl: lastfmUrl ?? undefined,
      genres: genres ?? undefined,
      bio: bio ?? undefined,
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
