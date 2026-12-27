import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { enrichBand, getBandBySlugLight } from "@/lib/bands"
import { slugParamSchema } from "@/lib/validations/fields"
import { enforceRateLimit } from "@/lib/rate-limit"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const limited = await enforceRateLimit(request, {
    group: "external-cost",
    userId: session.user.id,
  })
  if (limited) return limited

  const { slug } = await params
  if (!slugParamSchema.safeParse(slug).success) {
    return NextResponse.json({ error: "Band not found" }, { status: 404 })
  }

  try {
    const band = await getBandBySlugLight(slug)
    if (!band) {
      return NextResponse.json({ error: "Band not found" }, { status: 404 })
    }

    if (!(await enrichBand(band.id, band.name))) {
      return NextResponse.json({ message: "No enrichment data available" })
    }

    const updatedBand = await getBandBySlugLight(slug)
    if (!updatedBand) {
      return NextResponse.json({ error: "Band not found" }, { status: 404 })
    }
    const { id, name, url, imageUrl, websiteUrl, genres } = updatedBand
    return NextResponse.json({
      id,
      name,
      slug: updatedBand.slug,
      url,
      imageUrl,
      websiteUrl,
      genres,
    })
  } catch (error) {
    Sentry.captureException(error)
    console.error("Error enriching band:", error)
    return NextResponse.json(
      { error: "Failed to enrich band data" },
      { status: 500 }
    )
  }
}
