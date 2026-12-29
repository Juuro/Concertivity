import * as Sentry from "@sentry/nextjs"
import { after, NextRequest, NextResponse } from "next/server"
import { requireActiveSession } from "@/lib/active-session"
import { headers } from "next/headers"
import {
  createBand,
  enrichBandData,
  findBandByName,
  freeBandSlug,
  type CreateBandInput,
} from "@/lib/bands"
import { isSameArtistName } from "@/utils/artistName"
import { enforceRateLimit } from "@/lib/rate-limit"
import { createBandSchema } from "@/lib/validations/bands"
import { parseBody } from "@/lib/validations/request"

/** Lets the caller use the existing band, but only if it has the same name. */
function conflict(
  name: string,
  existing: { id: string; name: string; slug: string } | null
) {
  const band =
    existing && isSameArtistName(existing.name, name)
      ? { id: existing.id, name: existing.name, slug: existing.slug }
      : null
  return NextResponse.json(
    { error: "A band with this name/slug already exists", band },
    { status: 409 }
  )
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

  const parsed = await parseBody(request, createBandSchema)
  if (!parsed.ok) return parsed.response
  const { name, websiteUrl, genres, slug: chosenSlug } = parsed.data

  try {
    const existing = await findBandByName(name)
    // With a chosen slug, a band that only shares the usual one is no conflict.
    if (existing && (!chosenSlug || isSameArtistName(existing.name, name))) {
      return conflict(name, existing)
    }

    const input: CreateBandInput = {
      name,
      slug: chosenSlug || (await freeBandSlug(name)),
      websiteUrl: websiteUrl ?? undefined,
      genres: genres ?? undefined,
      createdById: session.user.id,
    }

    const band = await createBand(input)

    // Image, website and genres; `after` keeps it alive past the response
    after(() => enrichBandData(band.id, band.name))

    return NextResponse.json(band, { status: 201 })
  } catch (error: any) {
    Sentry.captureException(error)
    console.error("Error creating band:", error)

    // Handle unique constraint violation
    if (error.code === "P2002") {
      // Somebody else may have added the band since the first look.
      const existing = await findBandByName(name).catch(() => null)
      return conflict(name, existing)
    }

    return NextResponse.json(
      { error: "Failed to create band" },
      { status: 500 }
    )
  }
}
