// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"
import { POST } from "./route"

const db = vi.hoisted(() => ({ user: { updateMany: vi.fn() } }))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({
  getSession: async () => ({ user: { id: "admin1", role: "admin" } }),
}))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))

beforeEach(() => {
  vi.resetAllMocks()
})

describe("POST /api/admin/users/cleanup-expired-bans", () => {
  test("lifts only bans that have expired", async () => {
    db.user.updateMany.mockResolvedValue({ count: 3 })

    const res = await POST()

    expect(await res.json()).toEqual({ unbannedCount: 3 })
    expect(db.user.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { banned: true, banExpires: { lt: expect.any(Date) } },
      data: { banned: false, banReason: null, banExpires: null },
    })
  })

  test("answers 500 when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    db.user.updateMany.mockRejectedValue(new Error("db down"))
    expect((await POST()).status).toBe(500)
  })
})
