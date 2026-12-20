import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import {
  buildAdjustmentData,
  buildSubscriptionData,
  buildTransactionData,
  buildTrialItem,
  buildWebhookEvent,
  PADDLE_TRIAL_ENV,
  stubPaddleEnv,
  type PrismaMock,
} from "@/test-utils/paddle"
import { cancelSubscription, getSubscription, getTransaction } from "./client"
import { resetPaddleConfigCacheForTests } from "./config"
import {
  handleAdjustmentCreated,
  handleSubscriptionEvent,
  handleTransactionCompleted,
  processPaddleWebhookEvent,
  redactWebhookPayload,
  reprocessWebhookEvent,
  syncSubscriptionFromPaddleData,
} from "./webhook-handler"

vi.mock("@/lib/prisma", async () => {
  const { makePrismaMock } = await import("@/test-utils/paddle")
  return { prisma: makePrismaMock() }
})

vi.mock("./client", () => ({
  getTransaction: vi.fn(),
  cancelSubscription: vi.fn(),
  getSubscription: vi.fn(),
}))

const db = prisma as unknown as PrismaMock
const getTx = vi.mocked(getTransaction)
const cancelSub = vi.mocked(cancelSubscription)
const getSub = vi.mocked(getSubscription)

function lastUpsert(): {
  create: Record<string, unknown>
  update: Record<string, unknown>
} {
  const call = db.subscription.upsert.mock.calls.at(-1)
  return (call as unknown[])[0] as {
    create: Record<string, unknown>
    update: Record<string, unknown>
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  db.$transaction.mockImplementation(async (cb: (tx: PrismaMock) => unknown) =>
    cb(db)
  )
  resetPaddleConfigCacheForTests()
  stubPaddleEnv()
  // By default the event's customer belongs to user_1, and checkout created the
  // transaction for user_1. Tests override these to cover the other cases.
  db.user.findFirst.mockResolvedValue({ id: "user_1" })
  db.paddleCheckoutTransaction.findUnique.mockResolvedValue({
    userId: "user_1",
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
  resetPaddleConfigCacheForTests()
})

describe("syncSubscriptionFromPaddleData", () => {
  it("ignores non-object data", async () => {
    await syncSubscriptionFromPaddleData(null)
    await syncSubscriptionFromPaddleData([])
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("upserts an active subscription for the user in custom_data", async () => {
    await syncSubscriptionFromPaddleData(buildSubscriptionData())
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "user_1" },
      data: { paddleCustomerId: "ctm_1" },
    })
    const { create, update } = lastUpsert()
    expect(create).toMatchObject({
      userId: "user_1",
      status: SubscriptionStatus.ACTIVE,
      paddleSubscriptionId: "sub_1",
      paddlePriceId: "pri_monthly",
      planKey: "monthly",
    })
    expect((create.currentPeriodEnd as Date).toISOString()).toBe(
      "2026-02-01T00:00:00.000Z"
    )
    expect(update).toMatchObject({ status: SubscriptionStatus.ACTIVE })
  })

  it("never trusts custom_data: the customer's owner gets the subscription", async () => {
    db.user.findFirst.mockResolvedValue({ id: "user_owner" })
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({ custom_data: { user_id: "victim" } })
    )
    expect(db.user.findFirst).toHaveBeenCalledWith({
      where: { paddleCustomerId: "ctm_1" },
      select: { id: true },
    })
    expect(db.paddleCheckoutTransaction.findUnique).not.toHaveBeenCalled()
    expect(lastUpsert().create).toMatchObject({ userId: "user_owner" })
    expect(db.user.update).not.toHaveBeenCalledWith({
      where: { id: "victim" },
      data: expect.anything(),
    })
  })

  it("fails for retry when only a custom_data claim names a user", async () => {
    // The customer is not linked yet: the claim alone must not link anyone.
    db.user.findFirst.mockResolvedValue(null)
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData())
    ).rejects.toThrow("subscription_webhook_missing_user")
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("drops a subscription event for a customer that GDPR erasure handled", async () => {
    // Erasure cancels the subscription, then Paddle sends subscription.canceled.
    db.user.findFirst.mockResolvedValue(null)
    db.adminActivity.findFirst.mockResolvedValue({ id: "audit_1" })
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData())
    ).resolves.toBeUndefined()
    expect(db.adminActivity.findFirst).toHaveBeenCalledWith({
      where: { action: "paddle_erasure", targetId: "ctm_1" },
      select: { id: true },
    })
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("keeps failing for retry when the unlinked customer was not erased", async () => {
    db.user.findFirst.mockResolvedValue(null)
    db.adminActivity.findFirst.mockResolvedValue(null)
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData())
    ).rejects.toThrow("subscription_webhook_missing_user")
    // Without a customer id there is nothing to match an erasure against.
    await expect(
      syncSubscriptionFromPaddleData(
        buildSubscriptionData({ customer_id: undefined })
      )
    ).rejects.toThrow("subscription_webhook_missing_user")
  })

  it("drops the event when another user already owns the customer", async () => {
    db.user.update.mockRejectedValue({ code: "P2002" })
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData())
    ).resolves.toBeUndefined()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("does not overwrite a lifetime grant", async () => {
    db.subscription.findUnique.mockResolvedValue({
      status: SubscriptionStatus.LIFETIME,
    })
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({ status: "canceled" })
    )
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("drops the event when the user was erased", async () => {
    db.user.update.mockRejectedValue({ code: "P2025" })
    await syncSubscriptionFromPaddleData(buildSubscriptionData())
    expect(db.subscription.upsert).not.toHaveBeenCalled()
    db.user.update.mockResolvedValue({})
    db.subscription.upsert.mockRejectedValue({ code: "P2003" })
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData())
    ).resolves.toBeUndefined()
  })

  it("drops the event when another user already holds the subscription id", async () => {
    db.user.update.mockResolvedValue({})
    db.subscription.upsert.mockRejectedValue({ code: "P2002" })
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData())
    ).resolves.toBeUndefined()
  })

  it("rethrows other storage errors from the customer link", async () => {
    db.user.update.mockRejectedValue(new Error("db down"))
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData())
    ).rejects.toThrow("db down")
  })

  it("prefers the explicit userId option", async () => {
    await syncSubscriptionFromPaddleData(buildSubscriptionData(), {
      userId: "user_opt",
    })
    expect(lastUpsert().create.userId).toBe("user_opt")
    expect(db.user.findFirst).not.toHaveBeenCalled()
  })

  it("falls back to the user linked to the Paddle customer", async () => {
    db.user.findFirst.mockResolvedValue({ id: "user_linked" })
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({ custom_data: null })
    )
    expect(db.user.findFirst).toHaveBeenCalledWith({
      where: { paddleCustomerId: "ctm_1" },
      select: { id: true },
    })
    expect(lastUpsert().create.userId).toBe("user_linked")
  })

  it("throws when the user cannot be resolved", async () => {
    db.user.findFirst.mockResolvedValue(null)
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData({ custom_data: {} }))
    ).rejects.toThrow("subscription_webhook_missing_user")
    await expect(
      syncSubscriptionFromPaddleData(
        buildSubscriptionData({ custom_data: {}, customer_id: undefined })
      )
    ).rejects.toThrow("subscription_webhook_missing_user")
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("throws when the subscription id is missing", async () => {
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData({ id: undefined }))
    ).rejects.toThrow("subscription_webhook_missing_id")
  })

  it("throws for an unknown Paddle status without writing", async () => {
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData({ status: "weird" }))
    ).rejects.toThrow("subscription_webhook_unknown_status:weird")
    await expect(
      syncSubscriptionFromPaddleData(buildSubscriptionData({ status: 5 }))
    ).rejects.toThrow("subscription_webhook_unknown_status:")
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it.each([
    ["trialing", SubscriptionStatus.TRIALING],
    ["active", SubscriptionStatus.ACTIVE],
    ["past_due", SubscriptionStatus.PAST_DUE],
    ["paused", SubscriptionStatus.PAUSED],
    ["canceled", SubscriptionStatus.CANCELED],
  ])("maps Paddle status %s", async (paddleStatus, expected) => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({ status: paddleStatus })
    )
    expect(lastUpsert().create.status).toBe(expected)
  })

  it("records the trial end from a recurring item", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        status: "trialing",
        items: [
          {
            recurring: true,
            price_id: "pri_yearly",
            trial_dates: { ends_at: "2026-01-15T00:00:00Z" },
          },
        ],
      })
    )
    const { create } = lastUpsert()
    expect(create.status).toBe(SubscriptionStatus.TRIALING)
    expect((create.trialEndsAt as Date).toISOString()).toBe(
      "2026-01-15T00:00:00.000Z"
    )
    expect(create.planKey).toBe("yearly")
  })

  it("ignores trial dates on non-recurring or malformed items", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        items: [
          "junk",
          {
            recurring: false,
            trial_dates: { ends_at: "2026-01-15T00:00:00Z" },
          },
          { recurring: true, trial_dates: "bad" },
          { recurring: true, trial_dates: { ends_at: "not a date" } },
          { recurring: true, price: { id: "pri_monthly" } },
        ],
      })
    )
    const { create } = lastUpsert()
    expect(create.trialEndsAt).toBeNull()
    expect(create.paddlePriceId).toBe("pri_monthly")
  })

  it("falls back to any priced item when none is marked recurring", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        items: ["junk", { price: { id: "pri_yearly" } }],
      })
    )
    expect(lastUpsert().create).toMatchObject({
      paddlePriceId: "pri_yearly",
      planKey: "yearly",
    })
  })

  it("stores no price when items are absent or unpriced", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({ items: undefined })
    )
    expect(lastUpsert().create.paddlePriceId).toBeNull()
    await syncSubscriptionFromPaddleData(buildSubscriptionData({ items: [{}] }))
    expect(lastUpsert().create.paddlePriceId).toBeNull()
  })

  it("leaves the plan empty for an unknown price id", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        items: [{ recurring: true, price_id: "pri_unknown" }],
      })
    )
    const { create, update } = lastUpsert()
    expect(create.planKey).toBeUndefined()
    expect(update.planKey).toBeUndefined()
    expect(create.paddlePriceId).toBe("pri_unknown")
  })

  it("uses next_billed_at when there is no billing period", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        current_billing_period: null,
        next_billed_at: "2026-03-01T00:00:00Z",
      })
    )
    expect((lastUpsert().create.currentPeriodEnd as Date).toISOString()).toBe(
      "2026-03-01T00:00:00.000Z"
    )
  })

  it("records canceled_at and skips the customer link without a customer id", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        status: "canceled",
        customer_id: undefined,
        canceled_at: "2026-01-20T00:00:00Z",
        current_billing_period: { ends_at: "garbage" },
        next_billed_at: null,
      }),
      { userId: "user_1" }
    )
    expect(db.user.update).not.toHaveBeenCalled()
    const { create } = lastUpsert()
    expect((create.canceledAt as Date).toISOString()).toBe(
      "2026-01-20T00:00:00.000Z"
    )
    expect(create.currentPeriodEnd).toBeNull()
  })
})

describe("trial lifecycle", () => {
  beforeEach(() => {
    stubPaddleEnv(PADDLE_TRIAL_ENV)
    resetPaddleConfigCacheForTests()
  })

  it("stores a trial started on the trial price with its plan and end date", async () => {
    await processPaddleWebhookEvent(
      buildWebhookEvent(
        "subscription.trialing",
        buildSubscriptionData({
          status: "trialing",
          items: [buildTrialItem("2026-01-15T00:00:00Z")],
        })
      ) as never
    )
    const { create } = lastUpsert()
    expect(create.status).toBe(SubscriptionStatus.TRIALING)
    expect(create.planKey).toBe("monthly")
    expect(create.paddlePriceId).toBe("pri_monthly_trial")
    expect((create.trialEndsAt as Date).toISOString()).toBe(
      "2026-01-15T00:00:00.000Z"
    )
    expect(create.cancelScheduledFor).toBeNull()
  })

  it("moves a trial to active on subscription.activated", async () => {
    await processPaddleWebhookEvent(
      buildWebhookEvent(
        "subscription.activated",
        buildSubscriptionData({ status: "active" }),
        "evt_activated"
      ) as never
    )
    expect(lastUpsert().update.status).toBe(SubscriptionStatus.ACTIVE)
  })

  it("moves a trial to past due when the first payment fails and keeps the trial end", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        status: "past_due",
        items: [buildTrialItem("2026-01-15T00:00:00Z")],
      })
    )
    const { update } = lastUpsert()
    expect(update.status).toBe(SubscriptionStatus.PAST_DUE)
    expect((update.trialEndsAt as Date).toISOString()).toBe(
      "2026-01-15T00:00:00.000Z"
    )
  })

  it("keeps the trial end and switches the plan when the price changes mid-trial", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        status: "trialing",
        items: [buildTrialItem("2026-01-15T00:00:00Z", "pri_yearly_trial")],
      })
    )
    const { update } = lastUpsert()
    expect(update.planKey).toBe("yearly")
    expect((update.trialEndsAt as Date).toISOString()).toBe(
      "2026-01-15T00:00:00.000Z"
    )
  })

  it("stores the date of a scheduled cancellation", async () => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        status: "trialing",
        items: [buildTrialItem()],
        scheduled_change: {
          action: "cancel",
          effective_at: "2026-01-15T00:00:00Z",
        },
      })
    )
    const { create, update } = lastUpsert()
    expect((create.cancelScheduledFor as Date).toISOString()).toBe(
      "2026-01-15T00:00:00.000Z"
    )
    expect((update.cancelScheduledFor as Date).toISOString()).toBe(
      "2026-01-15T00:00:00.000Z"
    )
  })

  it("creates one trial when the same trialing event is delivered twice", async () => {
    const event = buildWebhookEvent(
      "subscription.trialing",
      buildSubscriptionData({
        status: "trialing",
        items: [buildTrialItem("2026-01-15T00:00:00Z")],
      }),
      "evt_trial_1"
    ) as never
    db.paddleWebhookEvent.create
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "P2002" }))
    expect(await processPaddleWebhookEvent(event)).toEqual({ duplicate: false })
    expect(await processPaddleWebhookEvent(event)).toEqual({ duplicate: true })
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
  })

  it("drops a late event for an erased customer without storing its payload", async () => {
    db.adminActivity.findFirst.mockResolvedValue({ id: "act_1" })
    const event = buildWebhookEvent(
      "subscription.updated",
      buildSubscriptionData({ customer_id: "ctm_1" }),
      "evt_late_1"
    ) as never
    expect(await processPaddleWebhookEvent(event)).toEqual({ duplicate: false })
    expect(db.paddleWebhookEvent.create).not.toHaveBeenCalled()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("keeps a single subscription row per user whatever order events arrive in, and the last applied event wins until reconcile repairs it", async () => {
    // Documented limit (spec US4/AC2): events carry no ordering guard, so a stale
    // `trialing` applied after `active` briefly stores TRIALING. Every event
    // upserts on userId, so no second row or trial can result, and the daily
    // reconciliation restores the provider's state.
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({ status: "active" })
    )
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({
        status: "trialing",
        items: [buildTrialItem("2026-01-15T00:00:00Z")],
      })
    )
    const calls = db.subscription.upsert.mock.calls.map(
      (c) => c[0] as { where: unknown; update: { status: SubscriptionStatus } }
    )
    expect(calls).toHaveLength(2)
    expect(
      calls.every((c) => JSON.stringify(c.where) === '{"userId":"user_1"}')
    ).toBe(true)
    expect(calls.map((c) => c.update.status)).toEqual([
      SubscriptionStatus.ACTIVE,
      SubscriptionStatus.TRIALING,
    ])
  })

  it.each([
    ["no scheduled change", undefined],
    ["a null scheduled change", null],
    ["a pause", { action: "pause", effective_at: "2026-01-15T00:00:00Z" }],
    ["a cancel without a date", { action: "cancel" }],
    ["a cancel with an invalid date", { action: "cancel", effective_at: "x" }],
  ])("clears the scheduled cancellation for %s", async (_name, change) => {
    await syncSubscriptionFromPaddleData(
      buildSubscriptionData({ scheduled_change: change })
    )
    expect(lastUpsert().update.cancelScheduledFor).toBeNull()
  })
})

describe("handleSubscriptionEvent", () => {
  it.each([
    "subscription.created",
    "subscription.updated",
    "subscription.canceled",
    "subscription.past_due",
    "subscription.paused",
  ] as const)("syncs state for %s", async (type) => {
    await handleSubscriptionEvent(
      buildWebhookEvent(type, buildSubscriptionData()) as never
    )
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
  })
})

describe("handleTransactionCompleted", () => {
  beforeEach(() => {
    db.user.findUnique.mockResolvedValue({ lifetimeInvited: true })
  })

  it("trusts custom_data for a transaction that checkout created for that user", async () => {
    db.user.findFirst.mockResolvedValue(null)
    await handleTransactionCompleted(buildTransactionData({ id: "txn_ours" }))
    expect(db.paddleCheckoutTransaction.findUnique).toHaveBeenCalledWith({
      where: { transactionId: "txn_ours" },
      select: { userId: true },
    })
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "user_1" },
      data: { paddleCustomerId: "ctm_1" },
    })
    expect(lastUpsert().create).toMatchObject({ userId: "user_1" })
  })

  it("drops a custom_data claim for a transaction checkout never created", async () => {
    // Paddle.js lets any client send custom data: A names V in custom_data.
    db.paddleCheckoutTransaction.findUnique.mockResolvedValue(null)
    db.user.findFirst.mockResolvedValue(null)
    await expect(
      handleTransactionCompleted(buildTransactionData())
    ).resolves.toBeUndefined()
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("drops a claim for a transaction that checkout created for another user", async () => {
    db.paddleCheckoutTransaction.findUnique.mockResolvedValue({
      userId: "attacker",
    })
    db.user.findFirst.mockResolvedValue(null)
    await handleTransactionCompleted(buildTransactionData())
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("uses the customer's owner when the claim is not verified", async () => {
    db.paddleCheckoutTransaction.findUnique.mockResolvedValue(null)
    db.user.findFirst.mockResolvedValue({ id: "user_owner" })
    db.user.findUnique.mockResolvedValue({ lifetimeInvited: true })
    await handleTransactionCompleted(buildTransactionData())
    expect(lastUpsert().create).toMatchObject({ userId: "user_owner" })
  })

  it("uses the userId option of the checkout sync without a lookup", async () => {
    db.paddleCheckoutTransaction.findUnique.mockResolvedValue(null)
    db.user.findFirst.mockResolvedValue(null)
    await handleTransactionCompleted(buildTransactionData(), {
      userId: "user_sync",
    })
    expect(db.paddleCheckoutTransaction.findUnique).not.toHaveBeenCalled()
    expect(lastUpsert().create).toMatchObject({ userId: "user_sync" })
  })

  it("does not grant lifetime access to a user who was not invited", async () => {
    db.user.findUnique.mockResolvedValue({ lifetimeInvited: false })
    await expect(
      handleTransactionCompleted(buildTransactionData())
    ).resolves.toBeUndefined()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
    expect(db.subscription.count).not.toHaveBeenCalled()
    db.user.findUnique.mockResolvedValue(null)
    await handleTransactionCompleted(buildTransactionData())
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("ignores non-object data", async () => {
    await handleTransactionCompleted("nope")
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("drops a transaction for a customer that GDPR erasure handled", async () => {
    db.user.findFirst.mockResolvedValue(null)
    db.paddleCheckoutTransaction.findUnique.mockResolvedValue(null)
    db.adminActivity.findFirst.mockResolvedValue({ id: "audit_1" })
    await expect(
      handleTransactionCompleted(buildTransactionData({ custom_data: null }))
    ).resolves.toBeUndefined()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("does not relink an erased customer even for a verified claim", async () => {
    // The transaction row still names user_1, so the user resolves, but erasure
    // already handled this customer: a late event must not store its id again.
    db.adminActivity.findFirst.mockResolvedValue({ id: "audit_1" })
    await expect(
      handleTransactionCompleted(buildTransactionData())
    ).resolves.toBeUndefined()
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("throws when no user can be resolved", async () => {
    db.user.findFirst.mockResolvedValue(null)
    await expect(
      handleTransactionCompleted(buildTransactionData({ custom_data: null }))
    ).rejects.toThrow("transaction_completed_missing_user")
    await expect(
      handleTransactionCompleted(
        buildTransactionData({ custom_data: null, customer_id: undefined })
      )
    ).rejects.toThrow("transaction_completed_missing_user")
  })

  it("resolves the user through the Paddle customer", async () => {
    db.user.findFirst.mockResolvedValue({ id: "user_linked" })
    await handleTransactionCompleted(
      buildTransactionData({ custom_data: undefined })
    )
    expect(db.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: "user_linked" } })
    )
  })

  it("links the customer but does nothing else for a recurring price", async () => {
    await handleTransactionCompleted(
      buildTransactionData({
        items: [{ price: { id: "pri_monthly" } }],
      })
    )
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "user_1" },
      data: { paddleCustomerId: "ctm_1" },
    })
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("does nothing for items without a price", async () => {
    await handleTransactionCompleted(
      buildTransactionData({ items: ["junk", {}], customer_id: undefined })
    )
    await handleTransactionCompleted(buildTransactionData({ items: undefined }))
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("grants lifetime access for the lifetime price", async () => {
    await handleTransactionCompleted(buildTransactionData())
    expect(db.subscription.upsert).toHaveBeenCalledWith({
      where: { userId: "user_1" },
      create: {
        userId: "user_1",
        status: SubscriptionStatus.LIFETIME,
        paddleSubscriptionId: null,
        paddlePriceId: "pri_lifetime",
        planKey: "lifetime_beta",
      },
      update: {
        status: SubscriptionStatus.LIFETIME,
        paddlePriceId: "pri_lifetime",
        planKey: "lifetime_beta",
        paddleSubscriptionId: null,
      },
    })
    expect(db.subscription.count).not.toHaveBeenCalled()
  })

  it("cancels an active recurring subscription before the lifetime grant replaces it", async () => {
    db.subscription.findUnique.mockResolvedValue({
      status: SubscriptionStatus.ACTIVE,
      paddleSubscriptionId: "sub_monthly",
    })
    cancelSub.mockResolvedValue({} as never)
    await handleTransactionCompleted(buildTransactionData())
    expect(cancelSub).toHaveBeenCalledWith("sub_monthly", {
      effectiveFrom: "immediately",
    })
    expect(cancelSub.mock.invocationCallOrder[0]).toBeLessThan(
      db.subscription.upsert.mock.invocationCallOrder[0]!
    )
    expect(lastUpsert().update.paddleSubscriptionId).toBeNull()
    expect(lastUpsert().update.status).toBe(SubscriptionStatus.LIFETIME)
  })

  it("does not cancel anything for an already canceled local subscription", async () => {
    db.subscription.findUnique.mockResolvedValue({
      status: SubscriptionStatus.CANCELED,
      paddleSubscriptionId: "sub_old",
    })
    await handleTransactionCompleted(buildTransactionData())
    expect(cancelSub).not.toHaveBeenCalled()
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
  })

  it("fails without granting when the recurring subscription cannot be canceled", async () => {
    vi.useFakeTimers()
    db.subscription.findUnique.mockResolvedValue({
      status: SubscriptionStatus.ACTIVE,
      paddleSubscriptionId: "sub_monthly",
    })
    cancelSub.mockRejectedValue(new Error("5xx"))
    getSub.mockResolvedValue({ status: "active" } as never)
    const p = handleTransactionCompleted(buildTransactionData())
    const assertion = expect(p).rejects.toThrow("paddle_cancel_failed")
    await vi.runAllTimersAsync()
    await assertion
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("rejects a lifetime purchase after the deadline", async () => {
    vi.stubEnv("LIFETIME_OFFER_DEADLINE", "2026-06-01T00:00:00Z")
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-06-01T00:00:01Z"))
    await expect(
      handleTransactionCompleted(buildTransactionData())
    ).rejects.toThrow("lifetime_offer_deadline_passed")
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("accepts a lifetime purchase exactly at the deadline", async () => {
    vi.stubEnv("LIFETIME_OFFER_DEADLINE", "2026-06-01T00:00:00Z")
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-06-01T00:00:00Z"))
    await handleTransactionCompleted(buildTransactionData())
    expect(db.subscription.upsert).toHaveBeenCalled()
  })

  it("rejects a lifetime purchase once the seat cap is reached", async () => {
    vi.stubEnv("LIFETIME_OFFER_SEAT_CAP", "10")
    db.subscription.count.mockResolvedValue(10)
    await expect(
      handleTransactionCompleted(buildTransactionData())
    ).rejects.toThrow("lifetime_offer_seat_cap_reached")
    expect(db.subscription.count).toHaveBeenCalledWith({
      where: { status: SubscriptionStatus.LIFETIME, planKey: "lifetime_beta" },
    })
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("keeps an existing lifetime grant on a retry, even past the deadline or cap", async () => {
    vi.stubEnv("LIFETIME_OFFER_DEADLINE", "2026-06-01T00:00:00Z")
    vi.stubEnv("LIFETIME_OFFER_SEAT_CAP", "1")
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-07-01T00:00:00Z"))
    db.subscription.findUnique.mockResolvedValue({
      status: SubscriptionStatus.LIFETIME,
    })
    await handleTransactionCompleted(buildTransactionData())
    expect(db.subscription.count).not.toHaveBeenCalled()
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("drops the event when the user was erased", async () => {
    db.user.update.mockRejectedValue({ code: "P2025" })
    await handleTransactionCompleted(buildTransactionData())
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("drops a lifetime grant for an erased user without a customer link", async () => {
    db.subscription.upsert.mockRejectedValue({ code: "P2003" })
    await expect(
      handleTransactionCompleted(
        buildTransactionData({ customer_id: undefined })
      )
    ).resolves.toBeUndefined()
    db.subscription.upsert.mockRejectedValue(new Error("db down"))
    await expect(
      handleTransactionCompleted(
        buildTransactionData({ customer_id: undefined })
      )
    ).rejects.toThrow("db down")
  })

  it("accepts a lifetime purchase while seats remain", async () => {
    vi.stubEnv("LIFETIME_OFFER_SEAT_CAP", "10")
    db.subscription.count.mockResolvedValue(9)
    await handleTransactionCompleted(buildTransactionData())
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
  })
})

describe("handleAdjustmentCreated", () => {
  function lifetimeUser() {
    db.user.findFirst.mockResolvedValue({ id: "user_1" })
    db.subscription.findUnique.mockResolvedValue({
      id: "sub_row",
      status: SubscriptionStatus.LIFETIME,
    })
    getTx.mockResolvedValue({
      items: [{ price: { id: "pri_lifetime" } }],
    } as never)
  }

  it("keeps lifetime access when the refunded transaction is not the lifetime purchase", async () => {
    lifetimeUser()
    getTx.mockResolvedValue({
      items: [{ price: { id: "pri_monthly" } }, { price: null }],
    } as never)
    await handleAdjustmentCreated(buildAdjustmentData())
    expect(getTx).toHaveBeenCalledWith("txn_life")
    expect(db.subscription.update).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  it("keeps lifetime access when the adjustment names no transaction", async () => {
    lifetimeUser()
    await handleAdjustmentCreated(
      buildAdjustmentData({ transaction_id: undefined })
    )
    expect(getTx).not.toHaveBeenCalled()
    expect(db.subscription.update).not.toHaveBeenCalled()
  })

  it("ignores non-object data and unapproved adjustments", async () => {
    await handleAdjustmentCreated(null)
    await handleAdjustmentCreated(
      buildAdjustmentData({ status: "pending_approval" })
    )
    await handleAdjustmentCreated(buildAdjustmentData({ status: undefined }))
    expect(db.user.findFirst).not.toHaveBeenCalled()
  })

  it("ignores adjustments without a customer or matching user", async () => {
    await handleAdjustmentCreated(
      buildAdjustmentData({ customer_id: undefined })
    )
    expect(db.user.findFirst).not.toHaveBeenCalled()
    db.user.findFirst.mockResolvedValue(null)
    await handleAdjustmentCreated(buildAdjustmentData())
    expect(db.subscription.findUnique).not.toHaveBeenCalled()
  })

  it("leaves non-lifetime subscriptions untouched", async () => {
    db.user.findFirst.mockResolvedValue({ id: "user_1" })
    db.subscription.findUnique.mockResolvedValue({
      id: "sub_row",
      status: SubscriptionStatus.ACTIVE,
    })
    await handleAdjustmentCreated(buildAdjustmentData())
    db.subscription.findUnique.mockResolvedValue(null)
    await handleAdjustmentCreated(buildAdjustmentData())
    expect(db.subscription.update).not.toHaveBeenCalled()
  })

  it("revokes lifetime access on a full refund and audits it", async () => {
    lifetimeUser()
    await handleAdjustmentCreated(buildAdjustmentData())
    expect(db.subscription.update).toHaveBeenCalledWith({
      where: { userId: "user_1" },
      data: {
        status: SubscriptionStatus.CANCELED,
        canceledAt: expect.any(Date),
      },
    })
    expect(db.adminActivity.create).toHaveBeenCalledWith({
      data: {
        userId: "user_1",
        action: "paddle_lifetime_revoked",
        targetType: "subscription",
        targetId: "sub_row",
        details: { reason: "refund" },
      },
    })
  })

  it("revokes lifetime access on a chargeback", async () => {
    lifetimeUser()
    await handleAdjustmentCreated(
      buildAdjustmentData({ action: "chargeback", items: [] })
    )
    expect(db.subscription.update).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["a partial refund", { items: [{ type: "partial" }] }],
    [
      "a mix of full and partial items",
      { items: [{ type: "full" }, { type: "partial" }] },
    ],
    ["a refund without items", { items: [] }],
    ["a refund with non-array items", { items: "x" }],
    ["a credit action", { action: "credit" }],
  ])("keeps lifetime access for %s", async (_label, overrides) => {
    lifetimeUser()
    await handleAdjustmentCreated(buildAdjustmentData(overrides))
    expect(db.subscription.update).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  it("treats a missing action as no refund", async () => {
    lifetimeUser()
    await handleAdjustmentCreated(buildAdjustmentData({ action: undefined }))
    expect(db.subscription.update).not.toHaveBeenCalled()
  })
})

describe("redactWebhookPayload", () => {
  it("passes through non-object payloads", () => {
    expect(redactWebhookPayload("x")).toBe("x")
    expect(redactWebhookPayload(null)).toBeNull()
  })

  it("redacts data that is not an object", () => {
    expect(redactWebhookPayload({ event_id: "e", data: "secret" })).toEqual({
      event_id: "e",
      data: "[redacted]",
    })
  })

  it("redacts billing details without mutating the input", () => {
    const input = {
      event_id: "e",
      data: { id: "txn_1", billing_details: { email: "a@b.c" } },
    }
    const out = redactWebhookPayload(input) as typeof input
    expect(out.data.billing_details).toBe("[redacted]")
    expect(out.data.id).toBe("txn_1")
    expect(input.data.billing_details).toEqual({ email: "a@b.c" })
  })

  it("keeps data without billing details as-is", () => {
    const input = { event_id: "e", data: { id: "x" } }
    expect(redactWebhookPayload(input)).toEqual(input)
  })
})

describe("processPaddleWebhookEvent", () => {
  const envelope = buildWebhookEvent(
    "subscription.created",
    buildSubscriptionData()
  ) as never

  it("stores, dispatches and marks the event processed", async () => {
    const result = await processPaddleWebhookEvent(envelope)
    expect(result).toEqual({ duplicate: false })
    expect(db.paddleWebhookEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventId: "evt_1",
        eventType: "subscription.created",
        customerId: "ctm_1",
      }),
    })
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
    expect(db.paddleWebhookEvent.update).toHaveBeenCalledWith({
      where: { eventId: "evt_1" },
      data: { processedAt: expect.any(Date), error: null },
    })
  })

  it("treats a unique violation as a duplicate and does no work", async () => {
    db.paddleWebhookEvent.create.mockRejectedValue({ code: "P2002" })
    const result = await processPaddleWebhookEvent(envelope)
    expect(result).toEqual({ duplicate: true })
    expect(db.subscription.upsert).not.toHaveBeenCalled()
    expect(db.paddleWebhookEvent.update).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  it("runs a redelivered event again when its first attempt failed", async () => {
    db.paddleWebhookEvent.create.mockRejectedValue({ code: "P2002" })
    db.paddleWebhookEvent.findFirst.mockResolvedValue({
      id: "row_1",
      eventId: "evt_1",
      eventType: "subscription.created",
      payload: { data: buildSubscriptionData() },
      error: "boom",
      processedAt: new Date(),
      createdAt: new Date(),
    })
    const result = await processPaddleWebhookEvent(envelope)
    expect(result).toEqual({ duplicate: true })
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
    expect(db.paddleWebhookEvent.update).toHaveBeenLastCalledWith({
      where: { id: "row_1" },
      data: { processedAt: expect.any(Date), error: null },
    })
  })

  it("does not run a redelivered event again when it was processed", async () => {
    db.paddleWebhookEvent.create.mockRejectedValue({ code: "P2002" })
    db.paddleWebhookEvent.findFirst.mockResolvedValue({
      id: "row_1",
      eventId: "evt_1",
      eventType: "subscription.created",
      payload: {},
      error: null,
      processedAt: new Date(),
      createdAt: new Date(Date.now() - 60 * 60 * 1000),
    })
    await processPaddleWebhookEvent(envelope)
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("runs a redelivered event again when its first attempt never finished", async () => {
    db.paddleWebhookEvent.create.mockRejectedValue({ code: "P2002" })
    db.paddleWebhookEvent.findFirst.mockResolvedValue({
      id: "row_1",
      eventId: "evt_1",
      eventType: "subscription.created",
      payload: { data: buildSubscriptionData() },
      error: null,
      processedAt: null,
      createdAt: new Date(Date.now() - 10 * 60 * 1000),
    })
    const result = await processPaddleWebhookEvent(envelope)
    expect(result).toEqual({ duplicate: true })
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
    expect(db.paddleWebhookEvent.update).toHaveBeenLastCalledWith({
      where: { id: "row_1" },
      data: { processedAt: expect.any(Date), error: null },
    })
  })

  it("leaves a recent unfinished event alone while its handler may still run", async () => {
    db.paddleWebhookEvent.create.mockRejectedValue({ code: "P2002" })
    db.paddleWebhookEvent.findFirst.mockResolvedValue({
      id: "row_1",
      eventId: "evt_1",
      eventType: "subscription.created",
      payload: { data: buildSubscriptionData() },
      error: null,
      processedAt: null,
      createdAt: new Date(),
    })
    await processPaddleWebhookEvent(envelope)
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("rethrows other storage errors without dispatching", async () => {
    db.paddleWebhookEvent.create.mockRejectedValue(new Error("db down"))
    await expect(processPaddleWebhookEvent(envelope)).rejects.toThrow("db down")
    db.paddleWebhookEvent.create.mockRejectedValue("string error")
    await expect(processPaddleWebhookEvent(envelope)).rejects.toBe(
      "string error"
    )
    expect(db.subscription.upsert).not.toHaveBeenCalled()
  })

  it("records the failure and rethrows when dispatch fails", async () => {
    db.subscription.upsert.mockRejectedValue(new Error("boom"))
    await expect(processPaddleWebhookEvent(envelope)).rejects.toThrow("boom")
    expect(db.paddleWebhookEvent.update).toHaveBeenCalledWith({
      where: { eventId: "evt_1" },
      data: { error: "boom", processedAt: expect.any(Date) },
    })
  })

  it("stringifies non-Error failures", async () => {
    db.subscription.upsert.mockRejectedValue("plain")
    await expect(processPaddleWebhookEvent(envelope)).rejects.toBe("plain")
    expect(db.paddleWebhookEvent.update).toHaveBeenCalledWith({
      where: { eventId: "evt_1" },
      data: { error: "plain", processedAt: expect.any(Date) },
    })
  })

  it("dispatches transaction and adjustment events", async () => {
    db.user.findUnique.mockResolvedValue({ lifetimeInvited: true })
    await processPaddleWebhookEvent(
      buildWebhookEvent(
        "transaction.completed",
        buildTransactionData()
      ) as never
    )
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)

    db.user.findFirst.mockResolvedValue({ id: "user_1" })
    db.subscription.findUnique.mockResolvedValue({
      id: "sub_row",
      status: SubscriptionStatus.LIFETIME,
    })
    getTx.mockResolvedValue({
      items: [{ price: { id: "pri_lifetime" } }],
    } as never)
    await processPaddleWebhookEvent(
      buildWebhookEvent(
        "adjustment.created",
        buildAdjustmentData(),
        "evt_2"
      ) as never
    )
    expect(db.subscription.update).toHaveBeenCalledTimes(1)
  })
})

describe("reprocessWebhookEvent", () => {
  const row = {
    id: "row_1",
    eventId: "evt_1",
    eventType: "subscription.updated",
    payload: { data: buildSubscriptionData({ status: "trialing" }) },
  }

  it("re-dispatches a stored event without inserting it again", async () => {
    await reprocessWebhookEvent(row)
    expect(db.paddleWebhookEvent.create).not.toHaveBeenCalled()
    expect(db.paddleWebhookEvent.update).toHaveBeenNthCalledWith(1, {
      where: { id: "row_1" },
      data: { lastRetryAt: expect.any(Date), retryCount: { increment: 1 } },
    })
    expect(db.subscription.upsert).toHaveBeenCalledTimes(1)
    expect(db.paddleWebhookEvent.update).toHaveBeenNthCalledWith(2, {
      where: { id: "row_1" },
      data: { processedAt: expect.any(Date), error: null },
    })
  })

  it("moves a trialing subscription to active when replayed with new state", async () => {
    await reprocessWebhookEvent({
      ...row,
      payload: { data: buildSubscriptionData({ status: "active" }) },
    })
    expect(lastUpsert().update.status).toBe(SubscriptionStatus.ACTIVE)
  })

  it("rejects a stored payload that is not an object", async () => {
    await expect(
      reprocessWebhookEvent({ ...row, payload: "x" })
    ).rejects.toThrow("invalid_stored_payload")
    expect(db.paddleWebhookEvent.update).not.toHaveBeenCalled()
  })

  it("rejects a stored event type that is no longer valid", async () => {
    await expect(
      reprocessWebhookEvent({ ...row, eventType: "customer.created" })
    ).rejects.toThrow(/invalid_stored_envelope/)
    expect(db.paddleWebhookEvent.update).not.toHaveBeenCalled()
  })

  it("counts the retry even when the handler fails again", async () => {
    db.subscription.upsert.mockRejectedValue(new Error("still broken"))
    await expect(reprocessWebhookEvent(row)).rejects.toThrow("still broken")
    expect(db.paddleWebhookEvent.update).toHaveBeenCalledTimes(1)
  })
})
