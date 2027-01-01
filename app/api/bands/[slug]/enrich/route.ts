import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { requireActiveSession } from "@/lib/active-session"
import { headers } from "next/headers"
import { enrichBand, getBandBySlugLight } from "@/lib/bands"
import { prisma } from "@/lib/prisma"
import { slugParamSchema } from "@/lib/validations/fields"
import { enforceRateLimit } from "@/lib/rate-limit"

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const caller = await requireActiveSession(await headers())
  if (!caller.ok) return caller.response
  const { session } = caller

  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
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

    // Log the admin activity
    await prisma.adminActivity.create({
      data: {
        userId: session.user.id,
        action: "band_enrich",
        targetType: "band",
        targetId: band.id,
        details: { bandName: band.name, imageOnly: false },
      },
    })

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
