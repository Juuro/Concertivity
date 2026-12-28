// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getSession as readSession } from "@/lib/auth"
import { buildCreateInputFromSetlist } from "@/lib/concerts/aiSearch"
import { createConcert } from "@/lib/concerts/mutations/create"
import { ConcertAlreadyExistsError } from "@/lib/concerts/errors"
import { POST } from "./route"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/concerts/aiSearch", () => ({
  searchConcertCandidates: vi.fn(),
  buildCreateInputFromSetlist: vi.fn(),
}))
vi.mock("@/lib/concerts/mutations/create", () => ({ createConcert: vi.fn() }))
vi.mock("@/lib/concerts/revalidate", () => ({
  revalidateConcertCaches: vi.fn(),
}))

const { enforce } = vi.hoisted(() => ({ enforce: vi.fn() }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: enforce }))

const getSession = vi.mocked(readSession) as unknown as ReturnType<typeof vi.fn>

const body = { setlistId: "63de4613" }
const post = () =>
  POST(
    new NextRequest("http://localhost/api/concerts/from-setlist", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv("ENABLE_CONCERT_AI_SEARCH", "true")
  getSession.mockResolvedValue({ user: { id: "user_1" } })
  enforce.mockResolvedValue(null)
})

describe("POST /api/concerts/from-setlist rate limiting", () => {
  it("does not count a request while the feature flag is off", async () => {
    vi.stubEnv("ENABLE_CONCERT_AI_SEARCH", "false")
    const res = await post()
    expect(res.status).toBe(403)
    expect(enforce).not.toHaveBeenCalled()
  })

  it("does not count an unauthenticated request", async () => {
    getSession.mockResolvedValue(null)
    const res = await post()
    expect(res.status).toBe(401)
    expect(enforce).not.toHaveBeenCalled()
  })

  it("keeps its limits, counts both user and address, and fails closed", async () => {
    enforce.mockResolvedValue(
      Response.json({ error: "rate_limited" }, { status: 429 })
    )
    await post()
    expect(enforce).toHaveBeenCalledWith(expect.anything(), {
      group: "external-cost",
      scope: "from-setlist",
      userId: "user_1",
      user: { max: 20, window: "60 s" },
      ip: { max: 40, window: "60 s" },
      signedIn: "both",
      failClosed: true,
    })
  })

  it("passes a 429 through unchanged", async () => {
    const limited = Response.json(
      { error: "rate_limited", retryAfterSeconds: 60 },
      { status: 429, headers: { "Retry-After": "60" } }
    )
    enforce.mockResolvedValue(limited)
    const res = await post()
    expect(res).toBe(limited)
  })

  it("passes a 503 through unchanged", async () => {
    const unavailable = Response.json({ error: "unavailable" }, { status: 503 })
    enforce.mockResolvedValue(unavailable)
    const res = await post()
    expect(res.status).toBe(503)
  })
})

const build = vi.mocked(buildCreateInputFromSetlist)
const create = vi.mocked(createConcert)

const postRaw = (raw: string) =>
  POST(
    new NextRequest("http://localhost/api/concerts/from-setlist", {
      method: "POST",
      body: raw,
    })
  )
const built = {
  ok: true as const,
  input: {} as never,
  meta: { headliner: "Stones", venue: "O2", dateIso: "1999-07-04" },
}

describe("POST /api/concerts/from-setlist after the limit check", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  it("rejects a body that is not JSON", async () => {
    const res = await postRaw("nope")
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "Invalid JSON body" })
  })

  it("rejects a setlist id with the wrong format", async () => {
    const res = await postRaw(JSON.stringify({ setlistId: "../etc" }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "Invalid setlist id" })
    expect(build).not.toHaveBeenCalled()
  })

  it("adds the concert and returns where to edit it", async () => {
    build.mockResolvedValue(built as never)
    create.mockResolvedValue({ id: "c1" } as never)
    const res = await post()
    expect(res.status).toBe(201)
    const data = await res.json()
    expect(data.editPath).toBe("/concerts/edit/c1")
    expect(data.summary.toast).toBe("Added Stones — O2, 4 Jul 1999")
  })

  it.each([
    ["NOT_FOUND", 404],
    ["INVALID_DATE", 422],
    ["MISSING_COORDINATES", 422],
  ] as const)("maps %s to %i", async (code, status) => {
    build.mockResolvedValue({ ok: false, code } as never)
    const res = await post()
    expect(res.status).toBe(status)
    expect((await res.json()).code).toBe(code)
  })

  it("answers 409 with the existing concert when it is already listed", async () => {
    build.mockResolvedValue(built as never)
    create.mockRejectedValue(new ConcertAlreadyExistsError("c9"))
    const res = await post()
    expect(res.status).toBe(409)
    expect((await res.json()).editPath).toBe("/concerts/edit/c9")
  })

  it("answers 500 for any other failure", async () => {
    build.mockRejectedValue(new Error("db down"))
    const res = await post()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({
      error: "Couldn't add that concert. Please try again.",
    })
  })
})
