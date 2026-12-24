import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/auth"
import { headers } from "next/headers"
import { updateBand } from "@/lib/bands"
import { enforceRateLimit } from "@/lib/rate-limit"
import { updateBandSchema } from "@/lib/validations/bands"
import { slugParamSchema } from "@/lib/validations/fields"
import { parseBody } from "@/lib/validations/request"

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const session = await getSession(await headers())

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Only admins can edit band data
  if (session.user.role !== "admin") {
    return NextResponse.json(
      { error: "Only admins can edit band data" },
      { status: 403 }
    )
  }

  const limited = await enforceRateLimit(request, {
    group: "mutation",
    userId: session.user.id,
  })
  if (limited) return limited

  const slug = slugParamSchema.safeParse((await params).slug)
  if (!slug.success) {
    return NextResponse.json({ error: "Band not found" }, { status: 404 })
  }

  const parsed = await parseBody(request, updateBandSchema)
  if (!parsed.ok) return parsed.response
  const { name, websiteUrl, imageUrl } = parsed.data

  try {
    const updated = await updateBand(slug.data, {
      ...(name !== undefined && { name }),
      ...(websiteUrl !== undefined && { websiteUrl }),
      ...(imageUrl !== undefined && { imageUrl }),
      updatedById: session.user.id,
    })

    if (!updated) {
      return NextResponse.json({ error: "Band not found" }, { status: 404 })
    }

    return NextResponse.json(updated)
  } catch (error: unknown) {
    Sentry.captureException(error)
    console.error("Error updating band:", error)

    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "A band with this name already exists" },
        { status: 409 }
      )
    }

    return NextResponse.json(
      { error: "Failed to update band" },
      { status: 500 }
    )
  }
}
