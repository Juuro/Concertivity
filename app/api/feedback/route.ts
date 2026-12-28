import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { readActiveSession } from "@/lib/active-session"
import { feedbackBodySchema } from "@/lib/feedback/schema"
import { prisma } from "@/lib/prisma"
import { enforceRateLimit } from "@/lib/rate-limit"

function truncateUa(ua: string | null): string | undefined {
  if (!ua) return undefined
  const t = ua.trim()
  if (!t) return undefined
  return t.length > 512 ? t.slice(0, 512) : t
}

/**
 * POST /api/feedback — store product feedback (bugs, features, general).
 * Auth optional, but banned users are refused; rate-limited per IP. No third-party scripts.
 */
export async function POST(request: NextRequest) {
  const limited = await enforceRateLimit(request, { group: "feedback" })
  if (limited) return limited

  const caller = await readActiveSession(request.headers)
  if (!caller.ok) return caller.response
  const userId = caller.session?.user.id ?? null

  let json: unknown
  try {
    json = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const parsed = feedbackBodySchema.safeParse(json)
  if (!parsed.success) {
    const first = parsed.error.flatten().fieldErrors
    const msg =
      first.category?.[0] ||
      first.message?.[0] ||
      first.pagePath?.[0] ||
      "Invalid input"
    return NextResponse.json({ error: msg }, { status: 400 })
  }

  const { category, message, pagePath } = parsed.data

  const userAgent = truncateUa(request.headers.get("user-agent"))

  try {
    await prisma.appFeedback.create({
      data: {
        category,
        message,
        userId,
        pagePath: pagePath ?? null,
        userAgent: userAgent ?? null,
      },
    })
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    Sentry.captureException(error)
    return NextResponse.json(
      { error: "Could not save feedback. Please try again." },
      { status: 500 }
    )
  }
}
