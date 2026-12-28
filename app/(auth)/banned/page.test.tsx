// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { checkUserBan } from "@/lib/ban"
import BannedPage from "./page"

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
}))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({ checkUserBan: vi.fn() }))
vi.mock("./BannedClient", () => ({ default: () => null }))

beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue({ user: { id: "u1" } } as never)
})

describe("/banned", () => {
  test("shows the ban to a banned user who is still signed in", async () => {
    vi.mocked(checkUserBan).mockResolvedValue({
      banned: true,
      reason: "spam",
      expiresAt: null,
    })

    const page = await BannedPage()

    expect(page.props).toEqual({ reason: "spam", expiresAt: null })
  })

  test("shows a banned admin their own ban while they act as a user", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u1" },
      session: { impersonatedBy: "admin1" },
    } as never)
    vi.mocked(checkUserBan).mockImplementation(async (id) =>
      id === "admin1" ? { banned: true, reason: "abuse" } : { banned: false }
    )

    const page = await BannedPage()

    expect(page.props).toEqual({ reason: "abuse", expiresAt: null })
  })

  test("sends everyone else away", async () => {
    vi.mocked(checkUserBan).mockResolvedValue({ banned: false })
    await expect(BannedPage()).rejects.toThrow("redirect:/")

    vi.mocked(getSession).mockResolvedValue(null)
    await expect(BannedPage()).rejects.toThrow("redirect:/login")
  })
})
