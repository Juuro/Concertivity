import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { searchVenuesEnhanced } from "@/lib/venues"
import { enforceRateLimit } from "@/lib/rate-limit"

/**
 * GET /api/venues/search
 * Search for event venues across multiple sources with intelligent ranking.
 *
 * Sources (in priority order):
 * 1. Database - User's concert history with personalized scoring
 * 2. Ticketmaster - Concert-specific venue database
 * 3. Photon/OpenStreetMap - General geocoding fallback
 *
 * Query parameters:
 * - q: Search query (required, 3-100 characters)
 * - lat: Latitude for biasing results (optional, -90 to 90)
 * - lon: Longitude for biasing results (optional, -180 to 180)
 *
 * Returns: Array of EnhancedVenueResult objects, sorted by relevance score
 *
 * Personalization fields (isUserVenue, userVisitCount) are only included
 * for authenticated users viewing their own venue history.
 */
export async function GET(request: NextRequest) {
  // Rate limiting (30/min per address, unchanged). The session is resolved later
  // and does not change the key: this route is limited by address only.
  const limited = await enforceRateLimit(request, {
    group: "public-read",
    scope: "venues-search",
    ip: { max: 30, window: "60 s" },
  })
  if (limited) return limited

  const searchParams = request.nextUrl.searchParams
  const query = searchParams.get("q")?.trim()

  // Input validation: query length
  if (!query || query.length < 3) {
    return NextResponse.json([])
  }
  if (query.length > 100) {
    return NextResponse.json([])
  }

  // Parse and validate lat/lon
  const latStr = searchParams.get("lat")
  const lonStr = searchParams.get("lon")
  let lat: number | undefined
  let lon: number | undefined

  if (latStr) {
    lat = parseFloat(latStr)
    if (isNaN(lat) || lat < -90 || lat > 90) {
      lat = undefined // Ignore invalid lat
    }
  }

  if (lonStr) {
    lon = parseFloat(lonStr)
    if (isNaN(lon) || lon < -180 || lon > 180) {
      lon = undefined // Ignore invalid lon
    }
  }

  // Fallback: use Vercel's IP-based geolocation headers when no explicit
  // coordinates were provided. These are injected automatically in production.
  // Coordinates are used transiently for result biasing only — never stored or logged (GDPR).
  if (lat === undefined && lon === undefined) {
    const geoLat = parseFloat(request.headers.get("x-vercel-ip-latitude") || "")
    const geoLon = parseFloat(
      request.headers.get("x-vercel-ip-longitude") || ""
    )
    if (
      !isNaN(geoLat) &&
      geoLat >= -90 &&
      geoLat <= 90 &&
      !isNaN(geoLon) &&
      geoLon >= -180 &&
      geoLon <= 180
    ) {
      lat = geoLat
      lon = geoLon
    }
  }

  // Get authenticated user (optional - for personalized results)
  let userId: string | undefined
  try {
    const session = await auth.api.getSession({ headers: request.headers })
    userId = session?.user?.id
  } catch {
    // Session lookup failed - continue without personalization
  }

  try {
    const results = await searchVenuesEnhanced(query, {
      userId,
      lat,
      lon,
    })
    return NextResponse.json(results)
  } catch (error) {
    Sentry.captureException(error)
    console.error("Venue search error:", error)
    return NextResponse.json(
      { error: "Failed to search venues" },
      { status: 500 }
    )
  }
}
