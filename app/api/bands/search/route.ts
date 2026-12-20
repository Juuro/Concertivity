import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { searchBandsWithSuggestions } from "@/lib/bandSearchMerge"
import type { BandSearchResponse } from "@/types/bandSearch"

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

  const response = await searchBandsWithSuggestions(query, limit)
  return NextResponse.json<BandSearchResponse>(response)
}
