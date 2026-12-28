// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { DELETE } from "./route"

const db = vi.hoisted(() => ({
  band: { findUnique: vi.fn(), delete: vi.fn() },
  concertBand: { deleteMany: vi.fn() },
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
const remove = (query = "", id = "b1") =>
  DELETE(request(`/api/admin/bands/b1${query}`, "DELETE"), context(id))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
  db.band.findUnique.mockResolvedValue({
    id: "b1",
    name: "Tool",
    slug: "tool",
    _count: { concerts: 2 },
  })
})

describe("DELETE /api/admin/bands/[id] input", () => {
  test("refuses an unknown force value", async () => {
    db.band.findUnique.mockResolvedValue({
      id: "b1",
      name: "Tool",
      slug: "tool",
      _count: { concerts: 0 },
    })
    expect((await remove("?force=yes")).status).toBe(400)
    expect(db.band.delete).not.toHaveBeenCalled()
  })

  test("answers like an unknown band for an over-long id", async () => {
    expect((await remove("", longId)).status).toBe(404)
    expect(db.band.findUnique).not.toHaveBeenCalled()
  })

  test("deletes when forced, as the admin screen asks", async () => {
    expect((await remove("?force=true")).status).toBe(200)
    expect(db.band.delete).toHaveBeenCalledOnce()
  })

  test("answers 403 before looking at the input", async () => {
    vi.mocked(getSession).mockResolvedValue(user as never)
    expect((await remove("?force=yes")).status).toBe(403)
  })
})
