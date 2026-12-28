// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getSession as readSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import {
  erasePaddleDataForUser,
  PaddleCancelFailedError,
} from "@/lib/paddle/gdpr"
import { DELETE } from "./route"

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => null),
}))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { signOut: vi.fn() } },
  getSession: vi.fn(),
}))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: { user: { delete: vi.fn() } } }))
vi.mock("@/lib/paddle/gdpr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/paddle/gdpr")>()),
  erasePaddleDataForUser: vi.fn(),
}))

const getSession = vi.mocked(readSession) as unknown as ReturnType<typeof vi.fn>
const erase = vi.mocked(erasePaddleDataForUser)
const deleteUser = vi.mocked(prisma.user.delete)

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  getSession.mockResolvedValue({ user: { id: "user_1" } })
})

describe("DELETE /api/user/account", () => {
  it("rejects unauthenticated requests", async () => {
    getSession.mockResolvedValue(null)
    expect(
      (await DELETE(new Request("http://localhost/api/user/account"))).status
    ).toBe(401)
    expect(erase).not.toHaveBeenCalled()
  })

  it("deletes the user after Paddle erasure", async () => {
    const res = await DELETE(new Request("http://localhost/api/user/account"))
    expect(res.status).toBe(200)
    expect(erase).toHaveBeenCalledWith("user_1")
    expect(deleteUser).toHaveBeenCalledWith({ where: { id: "user_1" } })
  })

  it("keeps the account and answers 502 when Paddle will not cancel", async () => {
    erase.mockRejectedValue(new PaddleCancelFailedError(new Error("5xx")))
    const res = await DELETE(new Request("http://localhost/api/user/account"))
    expect(res.status).toBe(502)
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it("answers 500 for other failures", async () => {
    erase.mockRejectedValue(new Error("db down"))
    expect(
      (await DELETE(new Request("http://localhost/api/user/account"))).status
    ).toBe(500)
    expect(deleteUser).not.toHaveBeenCalled()
  })
})
