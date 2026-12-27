import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import {
  BandConflictError,
  createBand,
  enrichBandData,
  type CreateBandInput,
} from "@/lib/bands"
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

  try {
    const input: CreateBandInput = {
      name,
      slug: parsed.data.slug || undefined,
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
  } catch (error) {
    if (error instanceof BandConflictError) {
      return NextResponse.json(
        { error: error.message, band: error.band },
        { status: 409 }
      )
    }

    Sentry.captureException(error)
    console.error("Error creating band:", error)
    return NextResponse.json(
      { error: "Failed to create band" },
      { status: 500 }
    )
  }
}
