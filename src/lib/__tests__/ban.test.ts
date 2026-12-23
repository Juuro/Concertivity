import { beforeEach, describe, expect, it, vi } from "vitest"
import { checkUserBan, isBanActive } from "@/lib/ban"

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.findUnique, update: mocks.update },
  },
}))

const past = new Date("2000-01-01T00:00:00.000Z")
const future = new Date("2999-01-01T00:00:00.000Z")

describe("checkUserBan", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("reports a user without a ban as not banned", async () => {
    mocks.findUnique.mockResolvedValue({ banned: false })

    expect(await checkUserBan("u1")).toEqual({ banned: false })
    expect(mocks.update).not.toHaveBeenCalled()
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
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it("lifts an expired ban", async () => {
    mocks.findUnique.mockResolvedValue({ banned: true, banExpires: past })

    expect(await checkUserBan("u1")).toEqual({ banned: false })
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: { banned: false, banReason: null, banExpires: null },
    })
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
