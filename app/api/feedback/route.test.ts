// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { POST } from "./route"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => null) } },
}))
vi.mock("@/lib/prisma", () => ({
  prisma: { appFeedback: { create: vi.fn() } },
}))

const { enforce } = vi.hoisted(() => ({ enforce: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: enforce }))

const post = (body: unknown = {}) =>
  POST(
    new NextRequest("http://localhost/api/feedback", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  vi.resetAllMocks()
  enforce.mockResolvedValue(null)
})

describe("POST /api/feedback rate limiting", () => {
  it("uses the feedback group (12 per 15 minutes per address)", async () => {
    await post()
    expect(enforce).toHaveBeenCalledWith(expect.anything(), {
      group: "feedback",
    })
  })

  it("passes the unified 429 through before reading the body", async () => {
    const limited = Response.json(
      { error: "rate_limited", retryAfterSeconds: 900 },
      { status: 429, headers: { "Retry-After": "900" } }
    )
    enforce.mockResolvedValue(limited)
    const res = await post({ message: "A long enough message here" })
    expect(res).toBe(limited)
  })
})

const create = vi.mocked(prisma.appFeedback.create)
const getSession = vi.mocked(auth.api.getSession) as unknown as ReturnType<
  typeof vi.fn
>
const valid = {
  category: "BUG",
  message: "The map page crashes on load.",
  pagePath: "/map",
}
const postRaw = (raw: string, headers: Record<string, string> = {}) =>
  POST(
    new NextRequest("http://localhost/api/feedback", {
      method: "POST",
      body: raw,
      headers,
    })
  )

describe("POST /api/feedback after the limit check", () => {
  beforeEach(() => {
    getSession.mockResolvedValue(null)
  })

  it("rejects a body that is not JSON", async () => {
    const res = await postRaw("nope")
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "Invalid JSON body" })
  })

  it("rejects an invalid category", async () => {
    const res = await postRaw(JSON.stringify({ ...valid, category: "X" }))
    expect(res.status).toBe(400)
  })

  it("rejects a message that is too short", async () => {
    const res = await postRaw(JSON.stringify({ ...valid, message: "short" }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: "Please enter at least 10 characters.",
    })
  })

  it("stores anonymous feedback", async () => {
    const res = await postRaw(JSON.stringify(valid), { "user-agent": "UA/1" })
    expect(res.status).toBe(201)
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: null, userAgent: "UA/1" }),
    })
  })

  it("links feedback to the signed-in user", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" } })
    await postRaw(JSON.stringify(valid))
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: "u1", userAgent: null }),
    })
  })

  it("still stores feedback when the session lookup throws", async () => {
    getSession.mockRejectedValue(new Error("auth down"))
    const res = await postRaw(JSON.stringify(valid))
    expect(res.status).toBe(201)
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: null }),
    })
  })

  it("cuts a very long user agent to 512 characters", async () => {
    await postRaw(JSON.stringify(valid), { "user-agent": "x".repeat(600) })
    const data = create.mock.calls[0][0].data
    expect(data.userAgent).toHaveLength(512)
  })

  it("answers 500 when the database write fails", async () => {
    create.mockRejectedValue(new Error("db down"))
    const res = await postRaw(JSON.stringify(valid))
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      error: "Could not save feedback. Please try again.",
    })
  })
})
