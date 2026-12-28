// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { checkUserBan } from "@/lib/ban"
import { getUserConcertCounts } from "@/lib/concerts/stats"
import ProtectedLayout from "./layout"

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
}))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({ checkUserBan: vi.fn() }))
vi.mock("@/lib/concerts/stats", () => ({ getUserConcertCounts: vi.fn() }))
vi.mock("@/components/Header/header", () => ({ default: () => null }))
vi.mock("@/components/Footer/Footer", () => ({ default: () => null }))

const open = () => ProtectedLayout({ children: "private" })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getSession).mockResolvedValue({
    user: { id: "u1" },
    session: { impersonatedBy: "admin1" },
  } as never)
  vi.mocked(checkUserBan).mockResolvedValue({ banned: false })
})

describe("layout for signed-in pages", () => {
  test("sends anonymous visitors to the login", async () => {
    vi.mocked(getSession).mockResolvedValue(null)
    await expect(open()).rejects.toThrow("redirect:/login")
  })

  test.each(["u1", "admin1"])(
    "loads nothing when %s is banned",
    async (banned) => {
      vi.mocked(checkUserBan).mockImplementation(async (id) => ({
        banned: id === banned,
      }))

      await expect(open()).rejects.toThrow("redirect:/banned")
      expect(getUserConcertCounts).not.toHaveBeenCalled()
    }
  )

  test("shows the page when nobody is banned", async () => {
    await expect(open()).resolves.toBeDefined()
    expect(getUserConcertCounts).toHaveBeenCalledWith("u1")
  })
})
