import { NextRequest, NextResponse } from "next/server"
import { headers } from "next/headers"
import { z } from "zod"
import { getSession } from "@/lib/auth"
import { searchBandsWithSuggestions } from "@/lib/bandSearchMerge"
import type { BandSearchResponse } from "@/types/bandSearch"
import { enforceRateLimit } from "@/lib/rate-limit"

const DEFAULT_LIMIT = 10
const MAX_LIMIT = 50
const MAX_QUERY_LENGTH = 100

// Lenient on purpose: autocomplete should degrade, not 400. Missing or
// malformed values fall back to safe defaults instead of reaching the database.
const searchParamsSchema = z.object({
  q: z
    .string()
    .nullable()
    .transform((v) => (v ?? "").trim().slice(0, MAX_QUERY_LENGTH).trim()),
  limit: z
    .string()
    .nullable()
    .transform((v) => {
      const n = Number.parseInt(v ?? "", 10)
      return Number.isFinite(n)
        ? Math.min(Math.max(n, 1), MAX_LIMIT)
        : DEFAULT_LIMIT
    }),
})

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const { q: query, limit } = searchParamsSchema.parse({
    q: searchParams.get("q"),
    limit: searchParams.get("limit"),
  })

  if (query.length < 2) {
    return NextResponse.json<BandSearchResponse>({
      results: [],
      externalUnavailable: false,
    })
  }

  // Counted only once the query is long enough to reach a database or third
  // party. The session is optional: it only decides whose allowance is used.
  const session = await getSession(await headers())
  const limited = await enforceRateLimit(request, {
    group: "external-cost",
    // Own, higher per-user limit: typing sends a request per pause.
    scope: "band-search",
    user: { max: 60, window: "60 s" },
    userId: session?.user.id,
  })
  if (limited) return limited

  const response = await searchBandsWithSuggestions(query, limit)
  return NextResponse.json<BandSearchResponse>(response)
}
