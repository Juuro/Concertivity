import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { getPaddleEnvConfig } from "@/lib/paddle/config"
import { processPaddleWebhookEvent } from "@/lib/paddle/webhook-handler"
import { verifyPaddleWebhookSignature } from "@/lib/paddle/webhook-verify"
import { paddleWebhookEnvelope } from "@/lib/validations/paddle"

export const runtime = "nodejs"

function isWellFormedEnvelope(json: unknown): boolean {
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    return false
  }
  const r = json as Record<string, unknown>
  return (
    typeof r["event_id"] === "string" &&
    r["event_id"].length > 0 &&
    typeof r["event_type"] === "string" &&
    r["event_type"].length > 0
  )
}

export async function POST(request: NextRequest) {
  let cfg: ReturnType<typeof getPaddleEnvConfig>
  try {
    cfg = getPaddleEnvConfig()
  } catch {
    return NextResponse.json(
      { error: "Paddle is not configured" },
      { status: 503 }
    )
  }

  const rawBody = await request.text()
  const signature =
    request.headers.get("paddle-signature") ??
    request.headers.get("Paddle-Signature")

  const verified = verifyPaddleWebhookSignature(
    rawBody,
    signature,
    cfg.paddleWebhookSecret
  )
  if (!verified.ok) {
    return NextResponse.json({ error: verified.reason }, { status: 401 })
  }

  let json: unknown
  try {
    json = JSON.parse(rawBody) as unknown
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 })
  }

  const parsed = paddleWebhookEnvelope.safeParse(json)
  if (!parsed.success) {
    // A well-formed event of a type this app does not handle (for example
    // customer.updated) is acknowledged. A non-2xx answer would make Paddle
    // retry it and eventually disable the destination.
    if (isWellFormedEnvelope(json)) {
      return NextResponse.json({ ok: true, ignored: true })
    }
    return NextResponse.json({ error: "invalid_envelope" }, { status: 400 })
  }

  try {
    const { duplicate } = await processPaddleWebhookEvent(parsed.data)
    return NextResponse.json({ ok: true, duplicate })
  } catch (error) {
    Sentry.captureException(error)
    return NextResponse.json({ ok: false }, { status: 500 })
  }
}
