import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { searchMusicBrainzEvent } from "@/utils/musicbrainz"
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

  try {
    const mbResult = await searchMusicBrainzEvent(trimmedName)

    if (mbResult) {
      const isExactMatch =
        mbResult.name.toLowerCase() === trimmedName.toLowerCase()
      return NextResponse.json({
        found: true,
        name: mbResult.name,
        correctedName: isExactMatch ? undefined : mbResult.name,
      })
    }

    return NextResponse.json({ found: false })
  } catch (error) {
    Sentry.captureException(error)
    console.error("Error validating festival name:", error)
    return NextResponse.json({ found: false })
  }
}
