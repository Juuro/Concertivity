// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { POST } from "./route"

const { createBand, findUnique } = vi.hoisted(() => ({
  createBand: vi.fn(),
  findUnique: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => ({ user: { id: "u1" } })) } },
}))
vi.mock("@/lib/bands", () => ({ createBand, enrichBandData: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: { band: { findUnique } } }))

const post = (body: unknown = { name: "Tool" }) =>
  POST(
    new NextRequest("http://localhost/api/bands", {
      method: "POST",
      body: JSON.stringify(body),
    })
  )

beforeEach(() => {
  findUnique.mockReset()
  vi.spyOn(console, "error").mockImplementation(() => {})
  createBand.mockRejectedValue({ code: "P2002" })
})

describe("POST /api/bands for an existing band", () => {
  test("returns the band with the conflict", async () => {
    const band = { id: "b9", name: "TOOL", slug: "tool" }
    findUnique.mockResolvedValue(band)
    const res = await post()
    expect(res.status).toBe(409)
    expect((await res.json()).band).toEqual(band)
    expect(findUnique).toHaveBeenCalledWith({
      where: { slug: "tool" },
      select: { id: true, name: true, slug: true },
    })
  })

  test("does not offer a different band that shares the slug", async () => {
    findUnique.mockResolvedValue({ id: "b1", name: "44", slug: "44" })
    const res = await post({ name: "+44" })
    expect(res.status).toBe(409)
    expect((await res.json()).band).toBeNull()
  })

  test("looks nothing up for a name without a slug", async () => {
    const res = await post({ name: "Ария" })
    expect((await res.json()).band).toBeNull()
    expect(findUnique).not.toHaveBeenCalled()
  })

  test("answers 409 without a band when the lookup fails", async () => {
    findUnique.mockRejectedValue(new Error("down"))
    expect((await (await post()).json()).band).toBeNull()
  })
})

describe("POST /api/bands", () => {
  test("creates the band", async () => {
    createBand.mockResolvedValue({ id: "b2", name: "Tool", slug: "tool" })
    expect((await post()).status).toBe(201)
  })

  test("needs a name", async () => {
    expect((await post({})).status).toBe(400)
  })

  test("answers 500 for another failure", async () => {
    createBand.mockRejectedValue(new Error("down"))
    expect((await post()).status).toBe(500)
  })
})
