// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { auth, getSession as readSession } from "@/lib/auth"
import { deleteUserAndConcerts } from "@/lib/concerts/mutations/delete-account"
import { revalidateConcertCaches } from "@/lib/concerts/revalidate"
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
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/concerts/mutations/delete-account", () => ({
  deleteUserAndConcerts: vi.fn(),
}))
vi.mock("@/lib/concerts/revalidate", () => ({
  revalidateConcertCaches: vi.fn(),
}))
vi.mock("@/lib/paddle/gdpr", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/paddle/gdpr")>()),
  erasePaddleDataForUser: vi.fn(),
}))

const getSession = vi.mocked(readSession) as unknown as ReturnType<typeof vi.fn>
const erase = vi.mocked(erasePaddleDataForUser)
const deleteUser = vi.mocked(deleteUserAndConcerts)
const revalidate = vi.mocked(revalidateConcertCaches)
const signOut = vi.mocked(auth.api.signOut)

const DELETED = {
  message: "Your account and all associated data have been deleted.",
}
const FAILED = { error: "Failed to delete account. Please try again." }

const callRoute = () =>
  DELETE(new Request("http://localhost/api/user/account", { method: "DELETE" }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
  getSession.mockResolvedValue({ user: { id: "user_1" } })
})

describe("DELETE /api/user/account", () => {
  it("rejects unauthenticated requests", async () => {
    getSession.mockResolvedValue(null)
    expect((await callRoute()).status).toBe(401)
    expect(erase).not.toHaveBeenCalled()
    expect(deleteUser).not.toHaveBeenCalled()
    expect(revalidate).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it("erases Paddle data, deletes the account, refreshes caches and signs out, in this order", async () => {
    const res = await callRoute()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(DELETED)
    expect(erase).toHaveBeenCalledExactlyOnceWith("user_1")
    expect(deleteUser).toHaveBeenCalledExactlyOnceWith("user_1")
    expect(revalidate).toHaveBeenCalledExactlyOnceWith("user_1")
    expect(signOut).toHaveBeenCalledOnce()
    const order = [erase, deleteUser, revalidate, signOut].map(
      (step) => step.mock.invocationCallOrder[0]
    )
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it("still succeeds when the sign-out fails", async () => {
    signOut.mockRejectedValue(new Error("no session"))
    const res = await callRoute()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(DELETED)
    expect(revalidate).toHaveBeenCalledOnce()
  })

  it("keeps the account and answers 502 when Paddle will not cancel", async () => {
    erase.mockRejectedValue(new PaddleCancelFailedError(new Error("5xx")))
    const res = await callRoute()
    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({
      error:
        "Your subscription could not be cancelled right now, so your account was not deleted. Please try again shortly.",
    })
    expect(deleteUser).not.toHaveBeenCalled()
    expect(revalidate).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it("keeps the account and answers 500 when Paddle erasure fails otherwise", async () => {
    erase.mockRejectedValue(new Error("db down"))
    const res = await callRoute()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual(FAILED)
    expect(deleteUser).not.toHaveBeenCalled()
    expect(revalidate).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })

  it("answers 500 without refresh or sign-out when the deletion fails", async () => {
    deleteUser.mockRejectedValue(new Error("db down"))
    const res = await callRoute()
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual(FAILED)
    expect(revalidate).not.toHaveBeenCalled()
    expect(signOut).not.toHaveBeenCalled()
  })
})
