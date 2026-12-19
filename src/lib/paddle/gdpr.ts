import * as Sentry from "@sentry/nextjs"
import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import {
  anonymiseCustomer,
  cancelSubscription,
  getSubscription,
} from "./client"

function placeholderEmail(): string {
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 24)
  return `erased-${id}@noemail.invalid`
}

async function cancelWithRetries(
  paddleSubscriptionId: string,
  attempts = 3
): Promise<void> {
  let lastErr: unknown
  for (let i = 0; i < attempts; i++) {
    try {
      await cancelSubscription(paddleSubscriptionId, {
        effectiveFrom: "immediately",
      })
      return
    } catch (e) {
      lastErr = e
      await new Promise((r) => setTimeout(r, 400 * (i + 1)))
    }
  }
  throw lastErr
}

/** Paddle would not cancel the subscription, so erasure stopped before any local change. */
export class PaddleCancelFailedError extends Error {
  constructor(cause: unknown) {
    super("paddle_cancel_failed", { cause })
    this.name = "PaddleCancelFailedError"
  }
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
  if (
    sub?.paddleSubscriptionId &&
    sub.status !== SubscriptionStatus.CANCELED &&
    sub.status !== SubscriptionStatus.LIFETIME
  ) {
    try {
      await cancelWithRetries(sub.paddleSubscriptionId)
    } catch (cause) {
      // A retry after an earlier partial erasure cancels a subscription that is
      // already canceled: Paddle rejects that, but the goal is met.
      if (!(await isCanceledAtPaddle(sub.paddleSubscriptionId))) {
        // Abort before touching anything local: the subscription may still bill
        // at Paddle, and once the link is gone nothing here could find it again.
        // The caller can retry the whole erasure.
        throw new PaddleCancelFailedError(cause)
      }
    }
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

async function isCanceledAtPaddle(paddleSubscriptionId: string) {
  try {
    const remote = await getSubscription(paddleSubscriptionId)
    return remote.status === "canceled"
  } catch {
    return false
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
