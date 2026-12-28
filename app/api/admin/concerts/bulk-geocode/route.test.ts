// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { POST } from "./route"

const db = vi.hoisted(() => ({
  concert: { findMany: vi.fn() },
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
vi.mock("@/utils/data", () => ({ getGeocodingData: vi.fn() }))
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
const geocode = (body?: unknown) =>
  POST(request("/api/admin/concerts/bulk-geocode", "POST", body))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
  db.concert.findMany.mockResolvedValue([])
})

describe("POST /api/admin/concerts/bulk-geocode input", () => {
  test.each([
    ["no body", undefined],
    ["unreadable body", "{"],
    ["a text instead of a list", { concertIds: "c1" }],
    ["an empty list", { concertIds: [] }],
    ["a number in the list", { concertIds: [1] }],
    ["an over-long id", { concertIds: [longId] }],
    ["more than 100 ids", { concertIds: Array(101).fill("c1") }],
  ])("refuses %s", async (_label, body) => {
    expect((await geocode(body)).status).toBe(400)
    expect(db.concert.findMany).not.toHaveBeenCalled()
  })

  test("uses the first five ids", async () => {
    const concertIds = Array.from({ length: 7 }, (_, i) => `c${i}`)
    await geocode({ concertIds })
    expect(db.concert.findMany.mock.calls[0][0].where.id.in).toEqual(
      concertIds.slice(0, 5)
    )
  })
})
