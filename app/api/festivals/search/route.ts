import { NextRequest, NextResponse } from "next/server"
import { searchFestivals } from "@/lib/festivals"
import { enforceRateLimit } from "@/lib/rate-limit"
import { festivalSearchQuery } from "@/lib/validations/lists"
import { parseQuery } from "@/lib/validations/request"

export async function GET(request: NextRequest) {
  const limited = await enforceRateLimit(request, { group: "public-read" })
  if (limited) return limited

  const parsed = parseQuery(
    new URL(request.url).searchParams,
    festivalSearchQuery
  )
  if (!parsed.ok) return parsed.response
  const { q: query, limit } = parsed.data

  if (query.length < 2) {
    return NextResponse.json([])
  }

  const festivals = await searchFestivals(query, limit)
  return NextResponse.json(festivals)
}
