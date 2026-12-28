// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { POST } from "./route"

const db = vi.hoisted(() => ({
  userConcert: {
    findMany: vi.fn(),
    createMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  },
  concert: { findMany: vi.fn(), update: vi.fn(), count: vi.fn() },
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({
  getSession: async () => ({ user: { id: "admin1", role: "admin" } }),
}))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))

const migrate = () =>
  POST(new NextRequest("http://localhost/x", { method: "POST" }))

beforeEach(() => {
  vi.resetAllMocks()
  db.userConcert.findMany.mockResolvedValue([{ concertId: "linked" }])
  db.userConcert.groupBy.mockResolvedValue([{ userId: "u1" }])
  db.concert.findMany.mockResolvedValue([])
})

describe("POST /api/admin/migrate-shared-concerts", () => {
  test("links only concerts with an owner that are not linked yet", async () => {
    db.concert.findMany
      .mockResolvedValueOnce([
        { id: "linked", userId: "u1", cost: null },
        { id: "orphan", userId: null, cost: null },
        { id: "c1", userId: "u1", cost: 20 },
      ])
      .mockResolvedValueOnce([{ id: "c1", userId: "u1" }])

    const res = await migrate()

    expect((await res.json()).success).toBe(true)
    expect(db.userConcert.createMany).toHaveBeenCalledExactlyOnceWith({
      data: [{ userId: "u1", concertId: "c1", cost: 20 }],
      skipDuplicates: true,
    })
    expect(db.concert.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: "c1" },
      data: { createdById: "u1" },
    })
  })

  test("writes nothing when everything is migrated", async () => {
    expect((await migrate()).status).toBe(200)
    expect(db.userConcert.createMany).not.toHaveBeenCalled()
    expect(db.concert.update).not.toHaveBeenCalled()
  })

  test.each([new Error("db down"), "db down"])(
    "answers 500 when the database fails with %o",
    async (failure) => {
      vi.spyOn(console, "error").mockImplementation(() => {})
      db.concert.findMany.mockRejectedValue(failure)
      const res = await migrate()
      expect(res.status).toBe(500)
      expect((await res.json()).success).toBe(false)
    }
  )
})
