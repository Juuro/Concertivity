import * as Sentry from "@sentry/nextjs"
import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import {
  anonymiseCustomer,
  getTransaction,
  listCustomerSubscriptions,
} from "@/lib/paddle/client"
import {
  cancelAtPaddleOrConfirm,
  PaddleCancelFailedError,
} from "@/lib/paddle/cancel"

function placeholderEmail(): string {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 24)
  return `erased-${id}@noemail.invalid`
}

export { PaddleCancelFailedError }

function isNotFound(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false
  const code = (err as { code?: unknown }).code
  return code === "not_found" || code === "entity_not_found"
}

/** What Paddle holds for the user beyond the local mirror. */
interface PaddleFootprint {
  customerIds: Set<string>
  subscriptionIds: Set<string>
}

/**
 * Collects what to clean up. Customers: only the linked one. Subscriptions:
 * the local row's, those of the user's checkout transactions (a buyer whose
 * webhook has not landed has no link yet), every non-canceled one Paddle lists
 * for the linked customer, and those opened for this user on a customer found
 * through checkout.
 * Any failure aborts, because a missed subscription keeps billing once the link
 * is gone and nothing here could find it again.
 */
async function collectPaddleFootprint(
  userId: string,
  linkedCustomerId: string | null,
  localSubscriptionId: string | null
): Promise<PaddleFootprint> {
  const customerIds = new Set<string>()
  const subscriptionIds = new Set<string>()
  if (linkedCustomerId) customerIds.add(linkedCustomerId)
  if (localSubscriptionId) subscriptionIds.add(localSubscriptionId)

  // Customers that only the user's checkout transactions point to. The buyer
  // types the email at checkout, so a transaction can end up on somebody else's
  // customer: those customers and their subscriptions are not the user's to erase.
  const viaCheckout = new Set<string>()

  const checkouts = await prisma.paddleCheckoutTransaction.findMany({
    where: { userId },
    select: { transactionId: true },
  })
  for (const { transactionId } of checkouts) {
    try {
      const tx = await getTransaction(transactionId)
      if (tx.customerId && tx.customerId !== linkedCustomerId) {
        const other = await prisma.user.findFirst({
          where: { paddleCustomerId: tx.customerId, NOT: { id: userId } },
          select: { id: true },
        })
        if (!other) viaCheckout.add(tx.customerId)
      }
      if (tx.subscriptionId) subscriptionIds.add(tx.subscriptionId)
    } catch (cause) {
      if (isNotFound(cause)) continue
      throw new PaddleCancelFailedError(cause)
    }
  }

  // Only the linked customer is the user's to anonymise. A customer found
  // through checkout is not: ownership cannot be proven, so it is left alone and
  // only the subscriptions opened for this user are cancelled.
  for (const customerId of [...customerIds, ...viaCheckout]) {
    try {
      for (const sub of await listCustomerSubscriptions(customerId)) {
        if (sub.status === "canceled") continue
        if (viaCheckout.has(customerId) && sub.customData?.user_id !== userId) {
          continue
        }
        subscriptionIds.add(sub.id)
      }
    } catch (cause) {
      throw new PaddleCancelFailedError(cause)
    }
  }
  return { customerIds, subscriptionIds }
}

/**
 * GDPR Art. 17 — cancel Paddle subscriptions, anonymise customers, remove local mirror.
 */
export async function erasePaddleDataForUser(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, paddleCustomerId: true },
  })
  if (!user) {
    await prisma.subscription.deleteMany({ where: { userId } })
    return
  }

  const sub = await prisma.subscription.findUnique({ where: { userId } })
  const localId =
    sub?.paddleSubscriptionId &&
    sub.status !== SubscriptionStatus.CANCELED &&
    sub.status !== SubscriptionStatus.LIFETIME
      ? sub.paddleSubscriptionId
      : null

  // Abort before touching anything local if any subscription may still bill.
  // The caller can retry the whole erasure.
  const { customerIds, subscriptionIds } = await collectPaddleFootprint(
    userId,
    user.paddleCustomerId,
    localId
  )
  for (const id of subscriptionIds) {
    await cancelAtPaddleOrConfirm(id)
  }

  for (const customerId of customerIds) {
    try {
      await anonymiseCustomer(customerId, placeholderEmail())
    } catch (err) {
      // Best-effort: erasure still proceeds, but the customer's email and name
      // stay at Paddle until somebody anonymises them by hand.
      Sentry.captureException(err, { extra: { paddleCustomerId: customerId } })
    }

    // The audit row comes first: it is what tells the webhook handler that late
    // events for this customer are to be dropped. If a later step fails, the
    // retry still finds the customer link and runs the erasure again.
    await prisma.adminActivity.create({
      data: {
        userId,
        action: "paddle_erasure",
        targetType: "subscription",
        targetId: customerId,
        details: { paddleCustomerId: customerId },
      },
    })

    // Stored webhook payloads hold the customer's email and name.
    await prisma.paddleWebhookEvent.deleteMany({ where: { customerId } })
  }

  await prisma.subscription.deleteMany({ where: { userId } })
  if (user.paddleCustomerId) {
    await prisma.user.update({
      where: { id: userId },
      data: { paddleCustomerId: null },
    })
  }
}

export async function getSubscriptionExportData(userId: string) {
  const sub = await prisma.subscription.findUnique({
    where: { userId },
    select: {
      status: true,
      planKey: true,
      paddleSubscriptionId: true,
      paddlePriceId: true,
      currentPeriodEnd: true,
      trialEndsAt: true,
      canceledAt: true,
      cancelScheduledFor: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  return sub
}
