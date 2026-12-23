import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import type { PrismaMock } from "@/test-utils/paddle"
import {
  anonymiseCustomer,
  cancelSubscription,
  getSubscription,
  getTransaction,
  listCustomerSubscriptions,
} from "./client"
import {
  erasePaddleDataForUser,
  getSubscriptionExportData,
  PaddleCancelFailedError,
} from "./gdpr"

vi.mock("@/lib/prisma", async () => {
  const { makePrismaMock } = await import("@/test-utils/paddle")
  return { prisma: makePrismaMock() }
})
vi.mock("./client", () => ({
  anonymiseCustomer: vi.fn(),
  cancelSubscription: vi.fn(),
  getSubscription: vi.fn(),
  getTransaction: vi.fn(),
  listCustomerSubscriptions: vi.fn(),
}))

const db = prisma as unknown as PrismaMock
const cancel = vi.mocked(cancelSubscription)
const anonymise = vi.mocked(anonymiseCustomer)
const getSub = vi.mocked(getSubscription)
const listSubs = vi.mocked(listCustomerSubscriptions)
const getTx = vi.mocked(getTransaction)

// `deleteMany` is not part of the shared mock surface.
const deleteMany = vi.fn()
;(db.subscription as Record<string, unknown>).deleteMany = deleteMany

function withPaddleUser(sub: Record<string, unknown> | null) {
  db.user.findUnique.mockResolvedValue({
    id: "user_1",
    paddleCustomerId: "ctm_1",
  })
  db.subscription.findUnique.mockResolvedValue(sub)
}

const activeSub = {
  id: "row_1",
  status: SubscriptionStatus.ACTIVE,
  paddleSubscriptionId: "sub_1",
}

async function erase() {
  const p = erasePaddleDataForUser("user_1")
  await vi.runAllTimersAsync()
  return p
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  listSubs.mockResolvedValue([])
  db.paddleCheckoutTransaction.findMany.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

describe("erasePaddleDataForUser", () => {
  it("only removes the local mirror for users without a Paddle customer", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "user_1",
      paddleCustomerId: null,
    })
    await erase()
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: "user_1" } })
    expect(cancel).not.toHaveBeenCalled()
    expect(anonymise).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  it("handles an unknown user the same way", async () => {
    db.user.findUnique.mockResolvedValue(null)
    await erase()
    expect(deleteMany).toHaveBeenCalledTimes(1)
    expect(anonymise).not.toHaveBeenCalled()
  })

  it("cancels a trialing subscription immediately so no trial charge follows, before deleting", async () => {
    withPaddleUser({ ...activeSub, status: SubscriptionStatus.TRIALING })
    const order: string[] = []
    cancel.mockImplementation(async () => {
      order.push("cancel")
      return undefined as never
    })
    deleteMany.mockImplementation(async () => {
      order.push("delete")
    })
    await erase()
    expect(cancel).toHaveBeenCalledWith("sub_1", {
      effectiveFrom: "immediately",
    })
    expect(order).toEqual(["cancel", "delete"])
    expect(anonymise).toHaveBeenCalledTimes(1)
  })

  it("cancels the subscription before anonymising, then deletes and audits", async () => {
    withPaddleUser(activeSub)
    const order: string[] = []
    cancel.mockImplementation(async () => {
      order.push("cancel")
      return undefined as never
    })
    anonymise.mockImplementation(async () => {
      order.push("anonymise")
      return undefined as never
    })
    deleteMany.mockImplementation(async () => {
      order.push("delete")
    })

    await erase()

    expect(order).toEqual(["cancel", "anonymise", "delete"])
    expect(cancel).toHaveBeenCalledWith("sub_1", {
      effectiveFrom: "immediately",
    })
    expect(anonymise).toHaveBeenCalledWith(
      "ctm_1",
      expect.stringMatching(/^erased-[0-9a-f]{24}@noemail\.invalid$/)
    )
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "user_1" },
      data: { paddleCustomerId: null },
    })
    expect(db.adminActivity.create).toHaveBeenCalledWith({
      data: {
        userId: "user_1",
        action: "paddle_erasure",
        targetType: "subscription",
        targetId: "ctm_1",
        details: { paddleCustomerId: "ctm_1" },
      },
    })
  })

  it("uses a fresh placeholder email each time", async () => {
    withPaddleUser(null)
    await erase()
    await erase()
    const [a, b] = anonymise.mock.calls.map((c) => c[1])
    expect(a).not.toBe(b)
  })

  it.each([
    ["canceled", { status: SubscriptionStatus.CANCELED }],
    ["lifetime", { status: SubscriptionStatus.LIFETIME }],
    ["without a Paddle subscription id", { paddleSubscriptionId: null }],
  ])("does not cancel a %s subscription", async (_label, over) => {
    withPaddleUser({ ...activeSub, ...over })
    await erase()
    expect(cancel).not.toHaveBeenCalled()
    expect(anonymise).toHaveBeenCalledTimes(1)
  })

  it("retries a failing cancellation up to three times, then aborts without touching anything", async () => {
    withPaddleUser(activeSub)
    cancel.mockRejectedValue(new Error("5xx"))
    const p = erasePaddleDataForUser("user_1")
    const assertion = expect(p).rejects.toThrow(PaddleCancelFailedError)
    await vi.runAllTimersAsync()
    await assertion
    expect(cancel).toHaveBeenCalledTimes(3)
    // The subscription may still bill, so the link to it must survive.
    expect(anonymise).not.toHaveBeenCalled()
    expect(deleteMany).not.toHaveBeenCalled()
    expect(db.paddleWebhookEvent.deleteMany).not.toHaveBeenCalled()
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  it("deletes the stored webhook payloads of the customer", async () => {
    withPaddleUser(activeSub)
    cancel.mockResolvedValue({} as never)
    await erase()
    expect(db.paddleWebhookEvent.deleteMany).toHaveBeenCalledWith({
      where: { customerId: "ctm_1" },
    })
  })

  it("stops retrying after a successful attempt", async () => {
    withPaddleUser(activeSub)
    cancel
      .mockRejectedValueOnce(new Error("blip"))
      .mockResolvedValueOnce({} as never)
    await erase()
    expect(cancel).toHaveBeenCalledTimes(2)
  })

  it("treats anonymisation as best effort and still removes local data", async () => {
    withPaddleUser(activeSub)
    anonymise.mockRejectedValue(new Error("paddle down"))
    await erase()
    expect(deleteMany).toHaveBeenCalledTimes(1)
    expect(db.user.update).toHaveBeenCalledTimes(1)
    expect(db.adminActivity.create).toHaveBeenCalledTimes(1)
  })

  it("propagates local database failures", async () => {
    withPaddleUser(null)
    deleteMany.mockRejectedValue(new Error("db down"))
    const p = erasePaddleDataForUser("user_1")
    const assertion = expect(p).rejects.toThrow("db down")
    await vi.runAllTimersAsync()
    await assertion
    // The audit row is already written, and the customer link survives so a
    // retry runs the erasure again.
    expect(db.adminActivity.create).toHaveBeenCalledTimes(1)
    expect(db.user.update).not.toHaveBeenCalled()
  })

  it("writes the audit row before clearing the customer link", async () => {
    withPaddleUser(null)
    const order: string[] = []
    db.adminActivity.create.mockImplementation(async () => {
      order.push("audit")
    })
    db.user.update.mockImplementation(async () => {
      order.push("unlink")
    })
    await erase()
    expect(order).toEqual(["audit", "unlink"])
  })

  it("treats a subscription that is already canceled at Paddle as cancelled", async () => {
    withPaddleUser(activeSub)
    cancel.mockRejectedValue(new Error("already canceled"))
    getSub.mockResolvedValue({ status: "canceled" } as never)
    await erase()
    expect(getSub).toHaveBeenCalledWith("sub_1")
    expect(anonymise).toHaveBeenCalledTimes(1)
    expect(db.user.update).toHaveBeenCalledTimes(1)
  })

  it("still aborts when the subscription is not canceled at Paddle", async () => {
    withPaddleUser(activeSub)
    cancel.mockRejectedValue(new Error("5xx"))
    getSub.mockResolvedValue({ status: "active" } as never)
    const p = erasePaddleDataForUser("user_1")
    const assertion = expect(p).rejects.toThrow(PaddleCancelFailedError)
    await vi.runAllTimersAsync()
    await assertion
    expect(db.user.update).not.toHaveBeenCalled()
  })

  it("cancels a live subscription the local row does not know about", async () => {
    withPaddleUser(null)
    listSubs.mockResolvedValue([
      { id: "sub_remote", status: "active" },
      { id: "sub_old", status: "canceled" },
    ] as never)
    cancel.mockResolvedValue({} as never)
    await erase()
    expect(listSubs).toHaveBeenCalledWith("ctm_1")
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith("sub_remote", {
      effectiveFrom: "immediately",
    })
    expect(db.user.update).toHaveBeenCalledTimes(1)
  })

  it("cancels a live subscription behind a stale canceled local row", async () => {
    withPaddleUser({ ...activeSub, status: SubscriptionStatus.CANCELED })
    listSubs.mockResolvedValue([{ id: "sub_new", status: "past_due" }] as never)
    cancel.mockResolvedValue({} as never)
    await erase()
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(cancel).toHaveBeenCalledWith("sub_new", {
      effectiveFrom: "immediately",
    })
  })

  it("cancels the local and the remote subscription once each", async () => {
    withPaddleUser(activeSub)
    listSubs.mockResolvedValue([
      { id: "sub_1", status: "active" },
      { id: "sub_2", status: "active" },
    ] as never)
    cancel.mockResolvedValue({} as never)
    await erase()
    expect(cancel.mock.calls.map((c) => c[0]).sort()).toEqual([
      "sub_1",
      "sub_2",
    ])
  })

  it("aborts without touching anything when the subscription list fails", async () => {
    withPaddleUser(null)
    listSubs.mockRejectedValue(new Error("paddle down"))
    await expect(erasePaddleDataForUser("user_1")).rejects.toThrow(
      PaddleCancelFailedError
    )
    expect(anonymise).not.toHaveBeenCalled()
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  it("leaves a checkout customer that another account has linked alone", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "user_1",
      paddleCustomerId: null,
    })
    db.subscription.findUnique.mockResolvedValue(null)
    db.paddleCheckoutTransaction.findMany.mockResolvedValue([
      { transactionId: "txn_1" },
    ])
    getTx.mockResolvedValue({
      customerId: "ctm_other",
      subscriptionId: null,
    } as never)
    db.user.findFirst.mockResolvedValue({ id: "user_2" })
    await erase()
    expect(db.user.findFirst).toHaveBeenCalledWith({
      where: { paddleCustomerId: "ctm_other", NOT: { id: "user_1" } },
      select: { id: true },
    })
    expect(listSubs).not.toHaveBeenCalled()
    expect(cancel).not.toHaveBeenCalled()
    expect(anonymise).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  it("cancels only the user's own subscriptions on a customer found through checkout", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "user_1",
      paddleCustomerId: null,
    })
    db.subscription.findUnique.mockResolvedValue(null)
    db.paddleCheckoutTransaction.findMany.mockResolvedValue([
      { transactionId: "txn_1" },
    ])
    getTx.mockResolvedValue({
      customerId: "ctm_9",
      subscriptionId: null,
    } as never)
    db.user.findFirst.mockResolvedValue(null)
    listSubs.mockResolvedValue([
      { id: "sub_mine", status: "active", customData: { user_id: "user_1" } },
      {
        id: "sub_foreign",
        status: "active",
        customData: { user_id: "user_2" },
      },
      { id: "sub_nodata", status: "active", customData: null },
    ] as never)
    cancel.mockResolvedValue({} as never)
    await erase()
    expect(cancel.mock.calls.map((c) => c[0])).toEqual(["sub_mine"])
  })

  it("cancels but leaves the customer alone for a buyer whose webhook never linked it", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "user_1",
      paddleCustomerId: null,
    })
    db.subscription.findUnique.mockResolvedValue(null)
    db.paddleCheckoutTransaction.findMany.mockResolvedValue([
      { transactionId: "txn_1" },
    ])
    getTx.mockResolvedValue({
      customerId: "ctm_9",
      subscriptionId: "sub_9",
    } as never)
    cancel.mockResolvedValue({} as never)
    await erase()
    expect(getTx).toHaveBeenCalledWith("txn_1")
    expect(cancel).toHaveBeenCalledWith("sub_9", {
      effectiveFrom: "immediately",
    })
    // Ownership of a customer found through checkout cannot be proven, so it is
    // neither anonymised, nor marked erased, nor stripped of its events.
    expect(anonymise).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
    expect(db.paddleWebhookEvent.deleteMany).not.toHaveBeenCalled()
    // No link was stored, so none is cleared.
    expect(db.user.update).not.toHaveBeenCalled()
  })

  it("skips a checkout transaction without a customer yet", async () => {
    db.user.findUnique.mockResolvedValue({
      id: "user_1",
      paddleCustomerId: null,
    })
    db.subscription.findUnique.mockResolvedValue(null)
    db.paddleCheckoutTransaction.findMany.mockResolvedValue([
      { transactionId: "txn_1" },
    ])
    getTx.mockResolvedValue({ customerId: null, subscriptionId: null } as never)
    await erase()
    expect(cancel).not.toHaveBeenCalled()
    expect(anonymise).not.toHaveBeenCalled()
    expect(deleteMany).toHaveBeenCalledTimes(1)
  })

  it("aborts when a checkout transaction cannot be read", async () => {
    withPaddleUser(null)
    db.paddleCheckoutTransaction.findMany.mockResolvedValue([
      { transactionId: "txn_1" },
    ])
    getTx.mockRejectedValue(new Error("paddle down"))
    await expect(erasePaddleDataForUser("user_1")).rejects.toThrow(
      PaddleCancelFailedError
    )
    expect(anonymise).not.toHaveBeenCalled()
    expect(db.user.update).not.toHaveBeenCalled()
  })

  it("ignores a checkout transaction that Paddle no longer knows", async () => {
    withPaddleUser(null)
    db.paddleCheckoutTransaction.findMany.mockResolvedValue([
      { transactionId: "txn_gone" },
    ])
    getTx.mockRejectedValue(
      Object.assign(new Error("gone"), { code: "not_found" })
    )
    await erase()
    expect(db.user.update).toHaveBeenCalledTimes(1)
  })
})

describe("getSubscriptionExportData", () => {
  it("selects only user-facing subscription fields for the user", async () => {
    const row = { status: SubscriptionStatus.ACTIVE, planKey: "monthly" }
    db.subscription.findUnique.mockResolvedValue(row)
    expect(await getSubscriptionExportData("user_1")).toBe(row)
    const arg = db.subscription.findUnique.mock.calls[0]![0] as {
      where: unknown
      select: Record<string, boolean>
    }
    expect(arg.where).toEqual({ userId: "user_1" })
    expect(Object.keys(arg.select).sort()).toEqual(
      [
        "cancelScheduledFor",
        "canceledAt",
        "createdAt",
        "currentPeriodEnd",
        "paddlePriceId",
        "paddleSubscriptionId",
        "planKey",
        "status",
        "trialEndsAt",
        "updatedAt",
      ].sort()
    )
    expect(arg.select).not.toHaveProperty("userId")
  })

  it("returns null when there is no subscription", async () => {
    db.subscription.findUnique.mockResolvedValue(null)
    expect(await getSubscriptionExportData("user_1")).toBeNull()
  })
})
