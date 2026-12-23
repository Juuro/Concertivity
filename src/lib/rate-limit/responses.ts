import { NextResponse } from "next/server"

export type FailClosedScope = "ai-search" | "from-setlist"

const GENERIC_UNAVAILABLE_MESSAGE =
  "This feature is unavailable right now. Please try again shortly."

const UNAVAILABLE_MESSAGES: Record<FailClosedScope, string> = {
  "ai-search": "Search is unavailable right now. Please use the form below.",
  "from-setlist":
    "Adding is unavailable right now. Please add the show with the form below.",
}

/** Seconds a caller should wait after a store outage on a fail-closed route. */
export const UNAVAILABLE_RETRY_SECONDS = 30

/** 429: over the limit. The wait is a whole number of seconds, at least 1. */
export function limitedResponse(retryAfterSeconds: number): NextResponse {
  const seconds = Math.max(1, Math.ceil(retryAfterSeconds))
  return NextResponse.json(
    { error: "rate_limited", retryAfterSeconds: seconds },
    { status: 429, headers: { "Retry-After": String(seconds) } }
  )
}

/** 503: the shared store is unavailable and the route fails closed. */
export function unavailableResponse(scope?: string): NextResponse {
  const message =
    scope && scope in UNAVAILABLE_MESSAGES
      ? UNAVAILABLE_MESSAGES[scope as FailClosedScope]
      : GENERIC_UNAVAILABLE_MESSAGE
  return NextResponse.json(
    { error: message },
    {
      status: 503,
      headers: { "Retry-After": String(UNAVAILABLE_RETRY_SECONDS) },
    }
  )
}

/** 400: anonymous request whose client address cannot be determined. */
export function noAddressResponse(): NextResponse {
  return NextResponse.json(
    { error: "client_address_unavailable" },
    { status: 400 }
  )
}
