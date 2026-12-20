import type { Subscription as PaddleSubscription } from "@paddle/paddle-node-sdk"
import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import {
  getSubscription,
  getTransaction,
  listCustomerSubscriptions,
  listCustomersByEmail,
} from "@/lib/paddle/client"
import {
  handleTransactionCompleted,
  syncSubscriptionFromPaddleData,
} from "@/lib/paddle/webhook-handler"

/** Shape expected by `syncSubscriptionFromPaddleData` (matches webhook payloads). */
export function paddleSubscriptionRemoteToSyncData(
  remote: PaddleSubscription
): unknown {
  return {
    id: remote.id,
    status: remote.status,
    customer_id: remote.customerId,
    custom_data: remote.customData,
    current_billing_period: remote.currentBillingPeriod
      ? {
          starts_at: remote.currentBillingPeriod.startsAt,
          ends_at: remote.currentBillingPeriod.endsAt,
        }
      : null,
    next_billed_at: remote.nextBilledAt,
    canceled_at: remote.canceledAt,
    scheduled_change: remote.scheduledChange
      ? {
          action: remote.scheduledChange.action,
          effective_at: remote.scheduledChange.effectiveAt,
        }
      : null,
    items: remote.items.map((it) => ({
      recurring: it.recurring,
      price_id: it.price?.id,
      price: it.price ? { id: it.price.id } : null,
      trial_dates: it.trialDates
        ? {
            starts_at: it.trialDates.startsAt,
            ends_at: it.trialDates.endsAt,
          }
        : null,
    })),
  }
}

function subscriptionStatusPriority(status: string): number {
  switch (status) {
    case "active":
      return 0
    case "trialing":
      return 1
    case "past_due":
      return 2
    case "paused":
      return 3
    case "canceled":
      return 4
    default:
      return 5
  }
}

function pickPrimarySubscription(
  subs: PaddleSubscription[]
): PaddleSubscription | null {
  if (subs.length === 0) return null
  return [...subs].sort(
    (a, b) =>
      subscriptionStatusPriority(a.status) -
      subscriptionStatusPriority(b.status)
  )[0]!
}

function readUserIdFromCustomData(obj: unknown): string | null {
  if (obj === null || typeof obj !== "object" || Array.isArray(obj)) return null
  const r = obj as Record<string, unknown>
  const u = r["user_id"] ?? r["userId"]
  return typeof u === "string" && u.length > 0 ? u : null
}

function transactionIsPaid(status: string): boolean {
  return status === "completed" || status === "paid"
}

/**
 * Link a Concertivity user to their Paddle customer when webhooks did not run
 * (typical on localhost). Matches the logged-in user's email in Paddle.
 */
export async function discoverAndLinkPaddleCustomer(
  userId: string
): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerified: true, paddleCustomerId: true },
  })
  if (!user) return null
  if (user.paddleCustomerId) return user.paddleCustomerId
  // Linking goes by email alone, so only an address the user has proven is theirs.
  if (!user.emailVerified) return null

  const customers = await listCustomersByEmail(user.email)
  if (customers.length === 0) return null

  let linkedId: string | null = null
  for (const customer of customers) {
    const subs = await listCustomerSubscriptions(customer.id)
    if (pickPrimarySubscription(subs)) {
      linkedId = customer.id
      break
    }
  }
  if (!linkedId) {
    // No subscription to go by (for example a one-time purchase). Link only when
    // the email names exactly one customer: never guess between several.
    if (customers.length !== 1) return null
    linkedId = customers[0]!.id
  }

  await linkPaddleCustomerId(userId, linkedId)
  return linkedId
}

/**
 * `paddleCustomerId` is unique. When another account already holds the id, fail
 * with a stable error code instead of an opaque database error.
 */
async function linkPaddleCustomerId(
  userId: string,
  customerId: string
): Promise<void> {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { paddleCustomerId: customerId },
    })
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code: unknown }).code === "P2002"
    ) {
      throw new Error("paddle_customer_already_linked")
    }
    throw err
  }
}

/**
 * When webhooks never reached this deployment (common on localhost), the user
 * can still have `paddleCustomerId` and an active subscription in Paddle.
 * Pull the best matching subscription and upsert local `Subscription` rows.
 */
export async function trySyncSubscriptionFromPaddleApi(
  userId: string,
  customerId: string
): Promise<boolean> {
  // A lifetime grant is permanent: never overwrite it with an older (e.g.
  // canceled) recurring subscription found at Paddle.
  const local = await prisma.subscription.findUnique({
    where: { userId },
    select: { status: true },
  })
  if (local?.status === SubscriptionStatus.LIFETIME) return true

  const remotes = await listCustomerSubscriptions(customerId)
  const best = pickPrimarySubscription(remotes)
  if (!best) return false
  try {
    await syncSubscriptionFromPaddleData(
      paddleSubscriptionRemoteToSyncData(best),
      { userId }
    )
    return true
  } catch {
    return false
  }
}

/**
 * After overlay checkout completes, pull the paid transaction from Paddle and
 * hydrate local billing state without waiting for webhooks.
 */
export async function syncSubscriptionFromCheckoutTransaction(
  userId: string,
  transactionId: string
): Promise<boolean> {
  const tx = await getTransaction(transactionId)
  const customUserId = readUserIdFromCustomData(tx.customData)
  // Checkout always stamps the session user into custom_data. Require it, so a
  // foreign or dashboard-created transaction can never be claimed.
  if (customUserId !== userId) {
    throw new Error("transaction_user_mismatch")
  }
  // custom_data is client-supplied (Paddle.js accepts any), so it only names the
  // user. Linking a customer also requires that /api/paddle/checkout created
  // this transaction for this user, the same rule the webhook applies.
  const created = await prisma.paddleCheckoutTransaction.findUnique({
    where: { transactionId },
    select: { userId: true },
  })
  if (created?.userId !== userId) {
    throw new Error("transaction_user_mismatch")
  }
  if (!transactionIsPaid(tx.status)) {
    return false
  }

  const customerId = tx.customerId
  if (customerId) {
    await linkPaddleCustomerId(userId, customerId)
  }

  if (tx.subscriptionId) {
    const remote = await getSubscription(tx.subscriptionId)
    await syncSubscriptionFromPaddleData(
      paddleSubscriptionRemoteToSyncData(remote),
      { userId }
    )
    return true
  }

  // No subscription on a paid transaction means a one-time (lifetime) purchase.
  // Record it directly; syncing the customer's other subscriptions here could
  // pick an old canceled one and shadow the purchase.
  await handleTransactionCompleted(
    {
      id: transactionId,
      customer_id: customerId,
      custom_data: tx.customData ?? { user_id: userId },
      items: tx.items.map((it) => ({
        price_id: it.price?.id,
        price: it.price ? { id: it.price.id } : null,
      })),
    },
    // The transaction was just tied to the signed-in user above.
    { userId }
  )

  const local = await prisma.subscription.findUnique({
    where: { userId },
    select: { id: true },
  })
  return local != null
}

/**
 * Hydrate from the Paddle API when webhooks did not populate local rows, or
 * when a row exists but `planKey` is still empty (older syncs skipped items
 * without `recurring: true`).
 */
export async function ensureSubscriptionSyncedFromPaddle(
  userId: string
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      paddleCustomerId: true,
      subscription: {
        select: { id: true, planKey: true, paddleSubscriptionId: true },
      },
    },
  })
  if (!user) return

  let customerId = user.paddleCustomerId
  if (!customerId) {
    customerId = await discoverAndLinkPaddleCustomer(userId)
  }
  if (!customerId) return

  const sub = user.subscription
  if (!sub) {
    await trySyncSubscriptionFromPaddleApi(userId, customerId)
    return
  }
  if (!sub.planKey && sub.paddleSubscriptionId) {
    await trySyncSubscriptionFromPaddleApi(userId, customerId)
  }
}

/** Used by the post-checkout sync API and client refresh flows. */
export async function syncBillingForUser(
  userId: string,
  transactionId?: string
): Promise<boolean> {
  if (transactionId) {
    try {
      if (
        await syncSubscriptionFromCheckoutTransaction(userId, transactionId)
      ) {
        return true
      }
      // The transaction can still be billed/ready right after the overlay
      // closes: fall through to the customer's subscriptions instead of
      // reporting "not paid" and stopping.
    } catch {
      // Fall through to customer discovery when transaction lookup fails.
    }
  }

  const customerId =
    (await discoverAndLinkPaddleCustomer(userId)) ??
    (
      await prisma.user.findUnique({
        where: { id: userId },
        select: { paddleCustomerId: true },
      })
    )?.paddleCustomerId

  if (!customerId) return false
  return trySyncSubscriptionFromPaddleApi(userId, customerId)
}
