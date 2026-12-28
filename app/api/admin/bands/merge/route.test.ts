// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { POST } from "./route"

const db = vi.hoisted(() => ({
  band: { findUnique: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/generated/prisma/client", () => ({ Prisma: {} }))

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
const merge = (body?: unknown) =>
  POST(request("/api/admin/bands/merge", "POST", body))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
})

describe("POST /api/admin/bands/merge input", () => {
  test.each([
    ["no body", undefined],
    ["unreadable body", "{"],
    ["no target", { sourceId: "a" }],
    ["a number", { sourceId: 1, targetId: "b" }],
    ["an over-long id", { sourceId: longId, targetId: "b" }],
    ["the same band twice", { sourceId: "a", targetId: "a" }],
  ])("refuses %s", async (_label, body) => {
    expect((await merge(body)).status).toBe(400)
    expect(db.band.findUnique).not.toHaveBeenCalled()
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  test("looks up both bands for what the merge screen sends", async () => {
    await merge({ sourceId: "a", targetId: "b" })
    expect(db.band.findUnique).toHaveBeenCalledTimes(2)
  })
})
