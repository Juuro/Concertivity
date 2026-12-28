// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { POST } from "./route"

const db = vi.hoisted(() => ({
  band: { findMany: vi.fn() },
  adminActivity: { create: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/bands", () => ({ enrichBandData: vi.fn() }))
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}))

const admin = { user: { id: "admin1", role: "admin" } }
const user = { user: { id: "u2", role: "user" } }

const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method,
    body:
      body === undefined || typeof body === "string"
        ? (body as string | undefined)
        : JSON.stringify(body),
  })
const context = (id: string) => ({ params: Promise.resolve({ id }) })
const longId = "a".repeat(65)
const enrich = (body?: unknown) =>
  POST(request("/api/admin/bands/bulk-enrich", "POST", body))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
  db.band.findMany.mockResolvedValue([{ id: "b1", name: "Tool" }])
})

describe("POST /api/admin/bands/bulk-enrich input", () => {
  test.each([
    ["no body", undefined],
    ["unreadable body", "{"],
    ["a text instead of a list", { bandIds: "b1" }],
    ["an empty list", { bandIds: [] }],
    ["a number in the list", { bandIds: [1] }],
    ["an over-long id", { bandIds: [longId] }],
    ["more than 100 ids", { bandIds: Array(101).fill("b1") }],
    ["a non-boolean option", { bandIds: ["b1"], imageOnly: "false" }],
  ])("refuses %s", async (_label, body) => {
    expect((await enrich(body)).status).toBe(400)
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  test("uses the first ten ids", async () => {
    const bandIds = Array.from({ length: 12 }, (_, i) => `b${i}`)
    expect((await enrich({ bandIds, imageOnly: true })).status).toBe(200)
    expect(db.band.findMany.mock.calls[0][0].where.id.in).toEqual(
      bandIds.slice(0, 10)
    )
  })
})
