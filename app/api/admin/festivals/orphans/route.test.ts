// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { DELETE } from "./route"

const db = vi.hoisted(() => ({
  festival: { findMany: vi.fn(), count: vi.fn(), deleteMany: vi.fn() },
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
const remove = (body?: unknown) =>
  DELETE(request("/api/admin/festivals/orphans", "DELETE", body))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
  db.festival.findMany.mockResolvedValue([{ id: "f1", name: "Fest" }])
})

describe("DELETE /api/admin/festivals/orphans input", () => {
  test.each([
    ["no body", undefined],
    ["unreadable body", "{"],
    ["no list", {}],
    ["empty list", { festivalIds: [] }],
    ["a text instead of a list", { festivalIds: "f1" }],
    ["a number in the list", { festivalIds: [1] }],
    ["an over-long id", { festivalIds: [longId] }],
    ["more than 100 ids", { festivalIds: Array(101).fill("f1") }],
  ])("refuses %s and deletes nothing", async (_label, body) => {
    expect((await remove(body)).status).toBe(400)
    expect(db.festival.findMany).not.toHaveBeenCalled()
    expect(db.festival.deleteMany).not.toHaveBeenCalled()
  })

  test("deletes only the listed orphans", async () => {
    expect((await remove({ festivalIds: ["f1"] })).status).toBe(200)
    expect(db.festival.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["f1"] }, concerts: { none: {} } },
      select: { id: true, name: true },
    })
  })

  test("answers 403 before looking at the input", async () => {
    vi.mocked(getSession).mockResolvedValue(user as never)
    expect((await remove("{")).status).toBe(403)
  })
})
