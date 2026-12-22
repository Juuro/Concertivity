import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { startCheckout } from "@/lib/paddle/checkout"
import { enforceRateLimit } from "@/lib/rate-limit"
import { paddleCheckoutBodySchema } from "@/lib/validations/paddle"
import { FEATURE_FLAGS, isFeatureEnabled } from "@/utils/featureFlags"

export const runtime = "nodejs"

export async function POST(request: NextRequest) {
  if (!isFeatureEnabled(FEATURE_FLAGS.ENABLE_PAYWALL, false)) {
    return NextResponse.json({ error: "paywall_disabled" }, { status: 404 })
  }

  const session = await auth.api.getSession({
    headers: await headers(),
  })
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Each request can make several provider calls (eligibility lookup, transaction).
  const limited = await enforceRateLimit(request, {
    group: "mutation",
    scope: "paddle-checkout",
    userId: session.user.id,
    user: { max: 10, window: "60 s" },
    ip: null,
  })
  if (limited) return limited

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 })
  }

  const parsed = paddleCheckoutBodySchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 })
  }

  // The business rules live in the service layer (ADR 0002). Any lookup it makes
  // can fail (database, Paddle): answer with the same checkout_failed body
  // instead of an unhandled 500.
  try {
    const result = await startCheckout(session.user.id, parsed.data.planKey)
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      )
    }
    return NextResponse.json({
      transactionId: result.transactionId,
      trial: result.trial,
    })
  } catch (error) {
    Sentry.captureException(error)
    return NextResponse.json({ error: "checkout_failed" }, { status: 502 })
  }
}
