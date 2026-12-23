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

const post = () =>
  POST(
    new NextRequest("http://localhost/api/bands", {
      method: "POST",
      body: JSON.stringify({ name: "Tool" }),
    })
  )

beforeEach(() => {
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
})
