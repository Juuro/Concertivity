import {
  type PaddleWebhookEnvelope,
  paddleWebhookEnvelope,
} from "@/lib/validations/paddle"
import { prisma } from "@/lib/prisma"
import { Prisma, SubscriptionStatus } from "@/generated/prisma/client"
import { getTransaction } from "@/lib/paddle/client"
import { cancelAtPaddleOrConfirm } from "@/lib/paddle/cancel"
import { getPlanForPriceId, getPaddleEnvConfig } from "@/lib/paddle/config"

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null
}

function readUserIdFromCustomData(obj: unknown): string | null {
  const r = asRecord(obj)
  if (!r) return null
  const u = r["user_id"] ?? r["userId"]
  return typeof u === "string" && u.length > 0 ? u : null
}

function parseIsoDate(s: unknown): Date | null {
  if (typeof s !== "string") return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

function mapPaddleSubscriptionStatus(
  paddle: string
): SubscriptionStatus | null {
  switch (paddle) {
    case "trialing":
      return SubscriptionStatus.TRIALING
    case "active":
      return SubscriptionStatus.ACTIVE
    case "past_due":
      return SubscriptionStatus.PAST_DUE
    case "paused":
      return SubscriptionStatus.PAUSED
    case "canceled":
      return SubscriptionStatus.CANCELED
    default:
      return null
  }
}

type ResolvedWebhookUser =
  | { userId: string; unverifiedClaim?: false }
  | { userId: null; unverifiedClaim: boolean }

/**
 * Finds the user an event belongs to. `custom_data.user_id` is client-supplied
 * (Paddle.js accepts arbitrary custom data), so it is trusted only for a
 * transaction that /api/paddle/checkout created for that same user, which is
 * recorded server-side. Everything else resolves through the user who owns the
 * event's Paddle customer. `unverifiedClaim` tells the caller that a
 * custom_data claim was present and rejected.
 */
async function resolveWebhookUser(
  customData: unknown,
  customerId: string | null,
  transactionId: string | null
): Promise<ResolvedWebhookUser> {
  const claimed = readUserIdFromCustomData(customData)
  if (claimed && transactionId) {
    const created = await prisma.paddleCheckoutTransaction.findUnique({
      where: { transactionId },
      select: { userId: true },
    })
    if (created?.userId === claimed) return { userId: claimed }
  }
  if (customerId) {
    const owner = await prisma.user.findFirst({
      where: { paddleCustomerId: customerId },
      select: { id: true },
    })
    if (owner) return { userId: owner.id }
  }
  return { userId: null, unverifiedClaim: claimed !== null }
}

/**
 * True when GDPR erasure already handled this Paddle customer. Erasure writes a
 * `paddle_erasure` audit row keyed by the customer id, and that row outlives the
 * deleted user, so it doubles as the record of erased customers.
 */
async function isErasedCustomer(customerId: unknown): Promise<boolean> {
  if (typeof customerId !== "string" || !customerId) return false
  const erased = await prisma.adminActivity.findFirst({
    where: { action: "paddle_erasure", targetId: customerId },
    select: { id: true },
  })
  return erased != null
}

/**
 * Subscription events carry no checkout transaction id, so they resolve through
 * the customer link that the checkout and transaction events establish. Until
 * that link exists the event fails and is retried by the reconcile cron.
 */
async function resolveUserIdForSubscription(
  data: Record<string, unknown>
): Promise<string | null> {
  const resolved = await resolveWebhookUser(
    data["custom_data"],
    typeof data["customer_id"] === "string" ? data["customer_id"] : null,
    null
  )
  return resolved.userId
}

function firstRecurringPriceId(data: Record<string, unknown>): string | null {
  const items = data["items"]
  if (!Array.isArray(items)) return null
  for (const raw of items) {
    const it = asRecord(raw)
    if (!it) continue
    if (it["recurring"] !== true) continue
    const price = asRecord(it["price"])
    const id =
      (typeof it["price_id"] === "string" && it["price_id"]) ||
      (price && typeof price["id"] === "string" ? price["id"] : null)
    if (id) return id
  }
  return null
}

/** Prefer recurring line items; fall back to any priced line (Paddle.js payloads sometimes omit `recurring`). */
function primarySubscriptionPriceId(
  data: Record<string, unknown>
): string | null {
  const fromRecurring = firstRecurringPriceId(data)
  if (fromRecurring) return fromRecurring
  const items = data["items"]
  if (!Array.isArray(items)) return null
  for (const raw of items) {
    const it = asRecord(raw)
    if (!it) continue
    const price = asRecord(it["price"])
    const id =
      (typeof it["price_id"] === "string" && it["price_id"]) ||
      (price && typeof price["id"] === "string" ? price["id"] : null)
    if (id) return id
  }
  return null
}

function trialEndsAtFromData(data: Record<string, unknown>): Date | null {
  const items = data["items"]
  if (!Array.isArray(items)) return null
  for (const raw of items) {
    const it = asRecord(raw)
    if (!it || it["recurring"] !== true) continue
    const trial = asRecord(it["trial_dates"])
    if (!trial) continue
    const ends = parseIsoDate(trial["ends_at"])
    if (ends) return ends
  }
  return null
}

/** Effective date of a pending cancellation (e.g. cancel during a trial), else null. */
function cancelScheduledForFromData(
  data: Record<string, unknown>
): Date | null {
  const change = asRecord(data["scheduled_change"])
  if (!change || change["action"] !== "cancel") return null
  return parseIsoDate(change["effective_at"])
}

function currentPeriodEndFromData(data: Record<string, unknown>): Date | null {
  const period = asRecord(data["current_billing_period"])
  if (period) {
    const ends = parseIsoDate(period["ends_at"])
    if (ends) return ends
  }
  return parseIsoDate(data["next_billed_at"])
}

export async function syncSubscriptionFromPaddleData(
  data: unknown,
  options?: { userId?: string }
): Promise<void> {
  const d = asRecord(data)
  if (!d) return

  const userId = options?.userId ?? (await resolveUserIdForSubscription(d))
  if (!userId) {
    // Account erasure cancels the subscription, so Paddle's follow-up events
    // arrive for a customer that no longer links to anyone: nothing to sync.
    if (await isErasedCustomer(d["customer_id"])) return
    throw new Error("subscription_webhook_missing_user")
  }

  const subId = typeof d["id"] === "string" ? d["id"] : null
  if (!subId) throw new Error("subscription_webhook_missing_id")

  const paddleStatus = typeof d["status"] === "string" ? d["status"] : ""
  const status = mapPaddleSubscriptionStatus(paddleStatus)
  if (!status)
    throw new Error(`subscription_webhook_unknown_status:${paddleStatus}`)

  const priceId = primarySubscriptionPriceId(d)
  const planKey = priceId ? getPlanForPriceId(priceId) : null
  const customerId =
    typeof d["customer_id"] === "string" ? d["customer_id"] : null

  if (customerId && !(await linkPaddleCustomer(userId, customerId))) return

  // A lifetime grant is permanent: a late event for an older recurring
  // subscription must not downgrade it.
  const existing = await prisma.subscription.findUnique({
    where: { userId },
    select: { status: true },
  })
  if (existing?.status === SubscriptionStatus.LIFETIME) return

  try {
    await prisma.subscription.upsert({
      where: { userId },
      create: {
        userId,
        status,
        paddleSubscriptionId: subId,
        paddlePriceId: priceId,
        planKey: planKey ?? undefined,
        currentPeriodEnd: currentPeriodEndFromData(d),
        trialEndsAt: trialEndsAtFromData(d),
        canceledAt: parseIsoDate(d["canceled_at"]),
        cancelScheduledFor: cancelScheduledForFromData(d),
      },
      update: {
        status,
        paddleSubscriptionId: subId,
        paddlePriceId: priceId ?? undefined,
        planKey: planKey ?? undefined,
        currentPeriodEnd: currentPeriodEndFromData(d),
        trialEndsAt: trialEndsAtFromData(d),
        canceledAt: parseIsoDate(d["canceled_at"]),
        cancelScheduledFor: cancelScheduledForFromData(d),
      },
    })
  } catch (err) {
    // P2003: the account was erased after Paddle queued this event. P2002: another
    // user's row already holds this Paddle subscription id. Neither can be fixed
    // by a retry, so the event is dropped instead of failing until the cap.
    const code = prismaErrorCode(err)
    if (code === "P2003" || code === "P2002") return
    throw err
  }
}

function prismaErrorCode(err: unknown): string | null {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = (err as { code: unknown }).code
    return typeof code === "string" ? code : null
  }
  return null
}

/**
 * Stores the Paddle customer id on the user. Returns false when the user no
 * longer exists (account erased) or another user already owns the customer, so
 * the event can be dropped instead of failing forever.
 */
async function linkPaddleCustomer(
  userId: string,
  customerId: string
): Promise<boolean> {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { paddleCustomerId: customerId },
    })
    return true
  } catch (err) {
    // P2025: the account was erased. P2002: another user already owns this
    // customer. Neither can be fixed by a retry, so the event is dropped.
    const code = prismaErrorCode(err)
    if (code === "P2025" || code === "P2002") return false
    throw err
  }
}

export async function handleSubscriptionEvent(
  envelope: PaddleWebhookEnvelope
): Promise<void> {
  await syncSubscriptionFromPaddleData(envelope.data)
}

function firstTransactionPriceId(data: Record<string, unknown>): string | null {
  const items = data["items"]
  if (!Array.isArray(items)) return null
  for (const raw of items) {
    const it = asRecord(raw)
    if (!it) continue
    if (typeof it["price_id"] === "string" && it["price_id"])
      return it["price_id"]
    const price = asRecord(it["price"])
    if (price && typeof price["id"] === "string") return price["id"]
  }
  return null
}

export async function handleTransactionCompleted(
  data: unknown,
  options?: { userId?: string }
): Promise<void> {
  const d = asRecord(data)
  if (!d) return

  const customerId =
    typeof d["customer_id"] === "string" ? d["customer_id"] : null

  // `options.userId` comes from a caller that already tied the transaction to
  // the signed-in user (the post-checkout sync); webhooks never supply it.
  let resolvedUserId = options?.userId ?? null
  if (!resolvedUserId) {
    const resolved = await resolveWebhookUser(
      d["custom_data"],
      customerId,
      typeof d["id"] === "string" ? d["id"] : null
    )
    // A custom_data claim for a transaction that checkout never created: a
    // retry cannot make it genuine, so drop it instead of failing.
    if (resolved.userId === null && resolved.unverifiedClaim) return
    resolvedUserId = resolved.userId
  }
  if (!resolvedUserId) {
    if (await isErasedCustomer(customerId)) return
    throw new Error("transaction_completed_missing_user")
  }
  // A late event must not store an erased customer id on a user again, even when
  // the user still resolves (for example through a checkout-created transaction).
  if (await isErasedCustomer(customerId)) return

  if (customerId && !(await linkPaddleCustomer(resolvedUserId, customerId))) {
    return
  }

  const priceId = firstTransactionPriceId(d)
  const plan = priceId ? getPlanForPriceId(priceId) : null
  if (plan !== "lifetime_beta") {
    return
  }

  // Already granted (for example by the checkout sync): a retry must neither
  // count the user's own seat against the cap nor fail on the deadline.
  const existing = await prisma.subscription.findUnique({
    where: { userId: resolvedUserId },
    select: { status: true },
  })
  if (existing?.status === SubscriptionStatus.LIFETIME) return

  // The lifetime beta is invite-only. The checkout route enforces it, but a
  // transaction can also be opened with Paddle.js directly, so the grant checks
  // it again here. A user who was not invited gets nothing; retrying cannot
  // change that, so the event is dropped instead of failing.
  const invitee = await prisma.user.findUnique({
    where: { id: resolvedUserId },
    select: { lifetimeInvited: true },
  })
  if (!invitee?.lifetimeInvited) return

  const cfg = getPaddleEnvConfig()
  const now = new Date()
  if (cfg.lifetimeOfferDeadline && now > cfg.lifetimeOfferDeadline) {
    throw new Error("lifetime_offer_deadline_passed")
  }

  // The grant replaces the local subscription link, so a recurring subscription
  // the user opened in the meantime would keep billing with nothing pointing at
  // it. Cancel it first; if Paddle refuses the event fails and is retried.
  const recurring = await prisma.subscription.findUnique({
    where: { userId: resolvedUserId },
    select: { paddleSubscriptionId: true, status: true },
  })
  if (
    recurring?.paddleSubscriptionId &&
    recurring.status !== SubscriptionStatus.CANCELED
  ) {
    await cancelAtPaddleOrConfirm(recurring.paddleSubscriptionId)
  }

  try {
    await prisma.$transaction(async (tx) => {
      if (cfg.lifetimeOfferSeatCap != null) {
        const count = await tx.subscription.count({
          where: {
            status: SubscriptionStatus.LIFETIME,
            planKey: "lifetime_beta",
          },
        })
        if (count >= cfg.lifetimeOfferSeatCap) {
          throw new Error("lifetime_offer_seat_cap_reached")
        }
      }

      await tx.subscription.upsert({
        where: { userId: resolvedUserId },
        create: {
          userId: resolvedUserId,
          status: SubscriptionStatus.LIFETIME,
          paddleSubscriptionId: null,
          paddlePriceId: priceId,
          planKey: "lifetime_beta",
        },
        update: {
          status: SubscriptionStatus.LIFETIME,
          paddlePriceId: priceId,
          planKey: "lifetime_beta",
          paddleSubscriptionId: null,
        },
      })
    })
  } catch (err) {
    // The account was erased after Paddle queued this event: nothing to grant.
    if (prismaErrorCode(err) === "P2003") return
    throw err
  }
}

export async function handleAdjustmentCreated(data: unknown): Promise<void> {
  const d = asRecord(data)
  if (!d) return

  const action = typeof d["action"] === "string" ? d["action"] : ""
  const status = typeof d["status"] === "string" ? d["status"] : ""
  if (status !== "approved") return

  const customerId =
    typeof d["customer_id"] === "string" ? d["customer_id"] : null
  if (!customerId) return

  const user = await prisma.user.findFirst({
    where: { paddleCustomerId: customerId },
    select: { id: true },
  })
  if (!user) return

  const sub = await prisma.subscription.findUnique({
    where: { userId: user.id },
  })
  if (!sub || sub.status !== SubscriptionStatus.LIFETIME) return

  const items = d["items"]
  const isFullRefund =
    action === "chargeback" ||
    (action === "refund" &&
      Array.isArray(items) &&
      items.length > 0 &&
      items.every((raw) => {
        const it = asRecord(raw)
        return it?.["type"] === "full"
      }))

  if (!isFullRefund) return

  // Only a refund of the lifetime purchase itself revokes the grant. A refund
  // of an older recurring transaction by the same customer must not.
  const transactionId =
    typeof d["transaction_id"] === "string" ? d["transaction_id"] : null
  if (!transactionId) return
  const refunded = await getTransaction(transactionId)
  const refundsLifetime = refunded.items.some((it) => {
    const priceId = it.price?.id
    return priceId ? getPlanForPriceId(priceId) === "lifetime_beta" : false
  })
  if (!refundsLifetime) return

  await prisma.subscription.update({
    where: { userId: user.id },
    data: {
      status: SubscriptionStatus.CANCELED,
      canceledAt: new Date(),
    },
  })

  await prisma.adminActivity.create({
    data: {
      userId: user.id,
      action: "paddle_lifetime_revoked",
      targetType: "subscription",
      targetId: sub.id,
      details: { reason: action },
    },
  })
}

export function redactWebhookPayload(payload: unknown): unknown {
  const r = asRecord(payload)
  if (!r) return payload
  const data = asRecord(r["data"])
  if (!data) return { ...r, data: "[redacted]" }
  const copy = { ...r, data: { ...data } }
  const nested = asRecord(copy.data)
  if (nested && "billing_details" in nested) {
    nested["billing_details"] = "[redacted]"
  }
  return copy
}

/** The Paddle customer an event is about, stored so erasure and export can find it. */
function customerIdOfEnvelope(envelope: PaddleWebhookEnvelope): string | null {
  const data = asRecord(envelope.data)
  if (!data) return null
  const id = data["customer_id"]
  return typeof id === "string" && id ? id : null
}

async function dispatch(envelope: PaddleWebhookEnvelope): Promise<void> {
  switch (envelope.event_type) {
    case "subscription.created":
    case "subscription.trialing":
    case "subscription.activated":
    case "subscription.updated":
    case "subscription.canceled":
    case "subscription.past_due":
    case "subscription.paused":
      await handleSubscriptionEvent(envelope)
      return
    case "transaction.completed":
      await handleTransactionCompleted(envelope.data)
      return
    case "adjustment.created":
      await handleAdjustmentCreated(envelope.data)
      return
  }
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: string }).code === "P2002"
  )
}

// A row with no processedAt was inserted but never finished (crash or timeout
// between insert and dispatch). Give a handler that is still running time to
// finish before a redelivery runs the event again.
const STUCK_EVENT_MIN_AGE_MS = 2 * 60 * 1000

function needsReprocess(row: {
  error: string | null
  processedAt: Date | null
  createdAt: Date
}): boolean {
  if (row.error) return true
  if (row.processedAt) return false
  return Date.now() - row.createdAt.getTime() >= STUCK_EVENT_MIN_AGE_MS
}

export async function processPaddleWebhookEvent(
  envelope: PaddleWebhookEnvelope
): Promise<{ duplicate: boolean }> {
  const customerId = customerIdOfEnvelope(envelope)
  // A late event for an erased customer must not put the payload (email, name)
  // back into the event table or the retry queue: acknowledge and drop it.
  if (customerId && (await isErasedCustomer(customerId))) {
    return { duplicate: false }
  }

  const payload = JSON.parse(JSON.stringify(envelope)) as Prisma.InputJsonValue
  try {
    await prisma.paddleWebhookEvent.create({
      data: {
        eventId: envelope.event_id,
        eventType: envelope.event_type,
        payload,
        customerId,
      },
    })
  } catch (err) {
    if (isUniqueViolation(err)) {
      // Paddle redelivers an event whose first attempt failed. Run it again
      // instead of acknowledging it, so the delivery retry can still succeed.
      const stored = await prisma.paddleWebhookEvent.findFirst({
        where: { eventId: envelope.event_id },
        select: {
          id: true,
          eventId: true,
          eventType: true,
          payload: true,
          error: true,
          processedAt: true,
          createdAt: true,
        },
      })
      if (stored && needsReprocess(stored)) {
        await reprocessWebhookEvent(stored)
      }
      return { duplicate: true }
    }
    throw err
  }

  try {
    await dispatch(envelope)
    await prisma.paddleWebhookEvent.update({
      where: { eventId: envelope.event_id },
      data: { processedAt: new Date(), error: null },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    await prisma.paddleWebhookEvent.update({
      where: { eventId: envelope.event_id },
      data: { error: msg, processedAt: new Date() },
    })
    throw err
  }

  return { duplicate: false }
}

export async function reprocessWebhookEvent(row: {
  id: string
  eventId: string
  eventType: string
  payload: unknown
}): Promise<void> {
  const p = asRecord(row.payload)
  if (!p) throw new Error("invalid_stored_payload")
  const parsed = paddleWebhookEnvelope.safeParse({
    event_id: row.eventId,
    event_type: row.eventType,
    data: p["data"],
  })
  if (!parsed.success) {
    throw new Error(`invalid_stored_envelope:${parsed.error.message}`)
  }
  const envelope = parsed.data

  await prisma.paddleWebhookEvent.update({
    where: { id: row.id },
    data: { lastRetryAt: new Date(), retryCount: { increment: 1 } },
  })

  await dispatch(envelope)
  await prisma.paddleWebhookEvent.update({
    where: { id: row.id },
    data: { processedAt: new Date(), error: null },
  })
}
