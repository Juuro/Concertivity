import { beforeEach, describe, expect, it, vi } from "vitest"
import { checkUserBan, isBanActive } from "@/lib/ban"

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.findUnique, updateMany: mocks.updateMany },
  },
}))

const past = new Date("2000-01-01T00:00:00.000Z")
const future = new Date("2999-01-01T00:00:00.000Z")

describe("checkUserBan", () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.updateMany.mockResolvedValue({ count: 1 })
  })

  it("reports a user without a ban as not banned", async () => {
    mocks.findUnique.mockResolvedValue({ banned: false })

    expect(await checkUserBan("u1")).toEqual({ banned: false })
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })

  it("returns reason and expiry of a running ban", async () => {
    mocks.findUnique.mockResolvedValue({
      banned: true,
      banReason: "spam",
      banExpires: future,
    })

    expect(await checkUserBan("u1")).toEqual({
      banned: true,
      reason: "spam",
      expiresAt: future,
    })
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })

  it("lifts an expired ban", async () => {
    mocks.findUnique.mockResolvedValue({ banned: true, banExpires: past })

    expect(await checkUserBan("u1")).toEqual({ banned: false })
    // The filter repeats the condition, so a ban saved in between survives.
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "u1", banned: true, banExpires: { lt: expect.any(Date) } },
      data: { banned: false, banReason: null, banExpires: null },
    })
  })

  it.each([
    ["reports a new ban saved in the meantime", true],
    ["accepts that another request lifted the ban", false],
  ])("%s", async (_label, banned) => {
    mocks.findUnique
      .mockResolvedValueOnce({ banned: true, banExpires: past })
      .mockResolvedValueOnce({ banned, banExpires: null })
    mocks.updateMany.mockResolvedValue({ count: 0 })

    expect((await checkUserBan("u1")).banned).toBe(banned)
  })

  it("never lifts a permanent ban", async () => {
    mocks.findUnique.mockResolvedValue({ banned: true, banExpires: null })

    expect((await checkUserBan("u1")).banned).toBe(true)
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })
})

describe("isBanActive", () => {
  it.each([
    [{ banned: false }, false],
    [{ banned: true, banExpires: null }, true],
    [{ banned: true, banExpires: future }, true],
    [{ banned: true, banExpires: past }, false],
  ])("%o -> %s", (user, expected) => {
    expect(isBanActive(user)).toBe(expected)
  })
})
