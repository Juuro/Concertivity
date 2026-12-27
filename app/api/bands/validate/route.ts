import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { isSameArtistName, toKeyboardPunctuation } from "@/utils/artistName"
import { FEATURE_FLAGS, isFeatureEnabled } from "@/utils/featureFlags"
import { searchMusicBrainzArtist } from "@/utils/musicbrainz"
import { enforceRateLimit } from "@/lib/rate-limit"
import { nameCheckQuery } from "@/lib/validations/lists"
import { parseQuery } from "@/lib/validations/request"

export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const limited = await enforceRateLimit(request, { group: "public-read" })
  if (limited) return limited

  const parsed = parseQuery(request.nextUrl.searchParams, nameCheckQuery)
  if (!parsed.ok) return parsed.response
  const trimmedName = parsed.data.name

  // Not "not found": nothing is looked up, so the form must not warn the user.
  if (!isFeatureEnabled(FEATURE_FLAGS.ENABLE_MUSICBRAINZ, true)) {
    return NextResponse.json(
      { error: "The band name check is switched off" },
      { status: 503 }
    )
  }

  try {
    const mbResult = await searchMusicBrainzArtist(trimmedName)

    if (mbResult) {
      const isSameName = isSameArtistName(mbResult.name, trimmedName)
      const differsInCaseOnly =
        mbResult.name.toLowerCase() === trimmedName.toLowerCase()
      return NextResponse.json({
        found: true,
        // Typographic marks would give the band another slug than typed ones.
        name:
          isSameName && !differsInCaseOnly
            ? toKeyboardPunctuation(mbResult.name)
            : mbResult.name,
        correctedName: isSameName ? undefined : mbResult.name,
        source: "musicbrainz",
      })
    }

    return NextResponse.json({ found: false })
  } catch (error) {
    Sentry.captureException(error)
    console.error("Error validating band name:", error)
    // Not "not found" either: the form goes on without a check or a warning.
    return NextResponse.json(
      { error: "Failed to check the band name" },
      { status: 503 }
    )
  }
}
