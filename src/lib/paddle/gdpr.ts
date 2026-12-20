import * as Sentry from "@sentry/nextjs"
import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { anonymiseCustomer, listCustomerSubscriptions } from "./client"
import { cancelAtPaddleOrConfirm, PaddleCancelFailedError } from "./cancel"

function placeholderEmail(): string {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 24)
  return `erased-${id}@noemail.invalid`
}

export { PaddleCancelFailedError }

/**
 * Every subscription of the customer that may still bill: the ones Paddle
 * lists plus the one the local row names (the row can be ahead of the list).
 */
async function billableSubscriptionIds(
  paddleCustomerId: string,
  localSubscriptionId: string | null
): Promise<string[]> {
  const ids = new Set<string>()
  if (localSubscriptionId) ids.add(localSubscriptionId)
  let remote
  try {
    remote = await listCustomerSubscriptions(paddleCustomerId)
  } catch (cause) {
    // Without the list a live subscription could be missed, and once the link
    // is gone nothing here could find it again.
    throw new PaddleCancelFailedError(cause)
  }
  for (const sub of remote) {
    if (sub.status !== "canceled") ids.add(sub.id)
  }
  return [...ids]
}

/**
 * GDPR Art. 17 — cancel Paddle subscriptions, anonymise customer, remove local mirror.
 */
export async function erasePaddleDataForUser(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, paddleCustomerId: true },
  })
  if (!user?.paddleCustomerId) {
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
  for (const id of await billableSubscriptionIds(
    user.paddleCustomerId,
    localId
  )) {
    await cancelAtPaddleOrConfirm(id)
  }

  try {
    await anonymiseCustomer(user.paddleCustomerId, placeholderEmail())
  } catch (err) {
    // Best-effort: erasure still proceeds, but the customer's email and name
    // stay at Paddle until somebody anonymises them by hand.
    Sentry.captureException(err, {
      extra: { paddleCustomerId: user.paddleCustomerId },
    })
  }

  // The audit row comes first: it is what tells the webhook handler that late
  // events for this customer are to be dropped. If a later step fails, the retry
  // still finds the customer link and runs the erasure again.
  await prisma.adminActivity.create({
    data: {
      userId,
      action: "paddle_erasure",
      targetType: "subscription",
      targetId: user.paddleCustomerId,
      details: { paddleCustomerId: user.paddleCustomerId },
    },
  })

  // Stored webhook payloads hold the customer's email and name.
  await prisma.paddleWebhookEvent.deleteMany({
    where: { customerId: user.paddleCustomerId },
  })
  await prisma.subscription.deleteMany({ where: { userId } })
  await prisma.user.update({
    where: { id: userId },
    data: { paddleCustomerId: null },
  })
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
