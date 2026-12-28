// @vitest-environment node
import * as Sentry from "@sentry/nextjs"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { cancelSubscriptionForBan } from "@/lib/paddle/ban"
import { DELETE, POST } from "./route"

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  session: { deleteMany: vi.fn() },
  adminActivity: { create: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/ban", async (original) => ({
  ...(await original<typeof import("@/lib/ban")>()),
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/paddle/ban", () => ({ cancelSubscriptionForBan: vi.fn() }))

const cancelSubscription = vi.mocked(cancelSubscriptionForBan)
const admin = { user: { id: "admin1", role: "admin" } }
const context = (id = "u2") => ({ params: Promise.resolve({ id }) })
const ban = (body?: unknown, id?: string) =>
  POST(
    new NextRequest("http://localhost/api/admin/users/u2/ban", {
      method: "POST",
      body:
        body === undefined || typeof body === "string"
          ? (body as string | undefined)
          : JSON.stringify(body),
    }),
    context(id)
  )
const banData = () => db.user.updateMany.mock.calls[0][0].data

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  cancelSubscription.mockResolvedValue({
    outcome: "not_needed",
    paddleSubscriptionId: null,
  })
  db.user.findUnique.mockResolvedValue({ id: "u2", banned: false })
  db.user.updateMany.mockResolvedValue({ count: 1 })
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
})

describe("POST /api/admin/users/[id]/ban input", () => {
  test.each([
    ["unreadable body", "{"],
    ["non-text reason", { reason: 5 }],
    ["empty expiry", { expiresAt: "" }],
    ["impossible date", { expiresAt: "2099-02-31T10:00" }],
    ["past expiry", { expiresAt: "2000-01-01T10:00:00Z" }],
    ["numeric expiry", { expiresAt: 4102444800000 }],
  ])("refuses %s and bans nobody", async (_label, body) => {
    expect((await ban(body)).status).toBe(400)
    expect(db.user.updateMany).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  test.each([undefined, {}, { expiresAt: null, reason: null }])(
    "bans permanently for %o",
    async (body) => {
      expect((await ban(body)).status).toBe(200)
      expect(banData()).toEqual({
        banned: true,
        banReason: null,
        banExpires: null,
      })
    }
  )

  test.each([
    "2099-01-01T10:00",
    "2099-01-01T10:00:00.000Z",
    "2099-01-01T10:00:00+01:00",
  ])("accepts the expiry %s", async (expiresAt) => {
    expect((await ban({ expiresAt })).status).toBe(200)
    expect(banData().banExpires).toEqual(new Date(expiresAt))
  })

  test("shortens a long reason", async () => {
    await ban({ reason: "a".repeat(600) })
    expect(banData().banReason).toHaveLength(500)
  })

  test("answers like an unknown user for an over-long id", async () => {
    const id = "a".repeat(65)
    expect((await ban({}, id)).status).toBe(404)
    const unban = await DELETE(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      context(id)
    )
    expect(unban.status).toBe(404)
    expect(db.user.findUnique).not.toHaveBeenCalled()
  })

  test("answers 403 before looking at the input", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u3", role: "user" },
    } as never)
    expect((await ban("{")).status).toBe(403)
  })
})

describe("POST /api/admin/users/[id]/ban sessions", () => {
  test("ends all sessions of the user, and only theirs, with the ban", async () => {
    // Only the transaction client can write, so a write outside it would fail.
    const tx = {
      user: { updateMany: vi.fn(async () => ({ count: 1 })) },
      session: { deleteMany: vi.fn() },
      adminActivity: { create: vi.fn() },
    }
    db.$transaction.mockImplementation(async (run) => run(tx))

    expect((await ban({})).status).toBe(200)

    expect(tx.session.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { OR: [{ userId: "u2" }, { impersonatedBy: "u2" }] },
    })
    expect(tx.user.updateMany).toHaveBeenCalledOnce()
    expect(tx.adminActivity.create).toHaveBeenCalledOnce()
    expect(db.user.updateMany).not.toHaveBeenCalled()
    expect(db.session.deleteMany).not.toHaveBeenCalled()
  })

  test.each([
    ["the ban", () => db.user.updateMany],
    ["ending the sessions", () => db.session.deleteMany],
    ["the activity record", () => db.adminActivity.create],
  ])("fails as a whole when %s fails", async (_label, step) => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    step().mockRejectedValue(new Error("db down"))
    expect((await ban({})).status).toBe(500)
    expect(cancelSubscription).not.toHaveBeenCalled()
  })

  test.each([
    ["an unreadable body", 400, () => ban("{")],
    ["a past expiry", 400, () => ban({ expiresAt: "2000-01-01T10:00:00Z" })],
    ["a self-ban", 400, () => ban({}, "admin1")],
    [
      "an unknown user",
      404,
      () => {
        db.user.findUnique.mockResolvedValue(null)
        return ban({})
      },
    ],
    [
      "a user with a running ban",
      400,
      () => {
        db.user.findUnique.mockResolvedValue({
          id: "u2",
          banned: true,
          banExpires: new Date("2999-01-01"),
        })
        return ban({})
      },
    ],
    [
      "a caller who is not an admin",
      403,
      () => {
        vi.mocked(getSession).mockResolvedValue({
          user: { id: "u3", role: "user" },
        } as never)
        return ban({})
      },
    ],
  ])("ends no session for %s", async (_label, status, call) => {
    expect((await call()).status).toBe(status)
    expect(db.session.deleteMany).not.toHaveBeenCalled()
    expect(cancelSubscription).not.toHaveBeenCalled()
  })

  test("keeps a ban that another admin saved in the meantime", async () => {
    db.user.updateMany.mockResolvedValue({ count: 0 })

    expect((await ban({})).status).toBe(400)
    expect(db.user.updateMany.mock.calls[0][0].where).toEqual({
      id: "u2",
      OR: [{ banned: false }, { banExpires: { lte: expect.any(Date) } }],
    })
    expect(db.session.deleteMany).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
    expect(cancelSubscription).not.toHaveBeenCalled()
  })

  test("bans again when the earlier ban has expired", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "u2",
      banned: true,
      banExpires: new Date("2000-01-01"),
    })
    expect((await ban({})).status).toBe(200)
    expect(db.session.deleteMany).toHaveBeenCalledOnce()
  })
})

describe("POST /api/admin/users/[id]/ban subscription", () => {
  test("cancels after the ban is saved and reports the outcome", async () => {
    let saved = false
    db.$transaction.mockImplementation(async (run) => {
      const result = await run(db)
      saved = true
      return result
    })
    cancelSubscription.mockImplementation(async () => {
      expect(saved).toBe(true)
      return { outcome: "scheduled", paddleSubscriptionId: "sub_1" }
    })

    const res = await ban({ expiresAt: "2099-01-01T10:00:00Z" })

    expect((await res.json()).subscriptionCancellation).toBe("scheduled")
    expect(cancelSubscription).toHaveBeenCalledExactlyOnceWith(
      "u2",
      new Date("2099-01-01T10:00:00Z")
    )
    expect(db.adminActivity.create).toHaveBeenCalledOnce()
  })

  test("keeps the ban and records a failed cancellation", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "u2",
      name: "Ann",
      banned: false,
    })
    cancelSubscription.mockResolvedValue({
      outcome: "failed",
      paddleSubscriptionId: "sub_1",
    })

    const res = await ban({})

    expect(res.status).toBe(200)
    expect((await res.json()).subscriptionCancellation).toBe("failed")
    expect(db.adminActivity.create).toHaveBeenLastCalledWith({
      data: {
        userId: "admin1",
        action: "user_ban_subscription_cancel_failed",
        targetType: "user",
        targetId: "u2",
        details: { userName: "Ann", paddleSubscriptionId: "sub_1" },
      },
    })
  })

  test("stays a success when the failure cannot be recorded", async () => {
    cancelSubscription.mockResolvedValue({
      outcome: "failed",
      paddleSubscriptionId: "sub_1",
    })
    db.adminActivity.create
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("db down"))

    expect((await ban({})).status).toBe(200)
    expect(Sentry.captureException).toHaveBeenCalledOnce()
  })

  test("a newer ban is not lifted by mistake", async () => {
    const banExpires = new Date("2999-01-01")
    db.user.findUnique.mockResolvedValue({
      id: "u2",
      banned: true,
      banReason: "spam",
      banExpires,
    })
    db.user.updateMany.mockResolvedValue({ count: 0 })

    const res = await DELETE(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      context()
    )

    expect(res.status).toBe(409)
    expect(db.user.updateMany.mock.calls[0][0].where).toEqual({
      id: "u2",
      banned: true,
      banReason: "spam",
      banExpires,
    })
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  test("is not touched when a ban is lifted", async () => {
    db.user.findUnique.mockResolvedValue({ id: "u2", banned: true })
    const res = await DELETE(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      context()
    )
    expect(res.status).toBe(200)
    expect(cancelSubscription).not.toHaveBeenCalled()
  })
})
