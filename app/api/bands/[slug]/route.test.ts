// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { PUT } from "./route"

const { updateBand } = vi.hoisted(() => ({ updateBand: vi.fn() }))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/bands", () => ({ updateBand }))

const put = (body: unknown, slug = "tool") =>
  PUT(
    new NextRequest("http://localhost/api/bands/tool", {
      method: "PUT",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) }
  )

const admin = { user: { id: "u1", role: "admin" } }

beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue(admin as never)
  updateBand.mockReset()
  updateBand.mockResolvedValue({ id: "b1" })
})

describe("PUT /api/bands/[slug] input", () => {
  test.each([
    ["blank name", { name: "  " }],
    ["long name", { name: "a".repeat(201) }],
    ["null name", { name: null }],
    ["bad website", { websiteUrl: "javascript:alert(1)" }],
    ["bad image", { imageUrl: "data:text/html,x" }],
    ["unreadable body", "{"],
  ])("refuses %s", async (_label, body) => {
    expect((await put(body)).status).toBe(400)
    expect(updateBand).not.toHaveBeenCalled()
  })

  test("keeps the link messages", async () => {
    const res = await put({ websiteUrl: "nope" })
    expect((await res.json()).error).toBe(
      "Invalid website URL. Must be a valid http:// or https:// URL."
    )
  })

  test("answers like an unknown band for an over-long slug", async () => {
    const res = await put({ name: "Tool" }, "a".repeat(401))
    expect(res.status).toBe(404)
    expect(updateBand).not.toHaveBeenCalled()
  })

  test("saves what the edit form sends", async () => {
    const res = await put({ name: "Tool", websiteUrl: null, imageUrl: null })
    expect(res.status).toBe(200)
    expect(updateBand).toHaveBeenCalledWith("tool", {
      name: "Tool",
      websiteUrl: null,
      imageUrl: null,
      updatedById: "u1",
    })
  })

  test("answers 403 before looking at the input", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u2", role: "user" },
    } as never)
    expect((await put({ name: 5 })).status).toBe(403)
  })
})
