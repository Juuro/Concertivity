import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import type { PaddlePlanKey } from "@/lib/paddle/config"
import { createCheckoutTransaction } from "@/lib/paddle/client"
import {
  getPaddleEnvConfig,
  getPriceIdForPlan,
  getTrialPriceIdForPlan,
  isLifetimeOfferOpen,
} from "@/lib/paddle/config"
import { isUserSuperfan } from "@/lib/paddle/entitlement"
import { getTrialEligibility } from "@/lib/paddle/trial"

export type StartCheckoutRefusal =
  | "paddle_not_configured"
  | "already_subscribed"
  | "lifetime_invite_only"
  | "lifetime_offer_closed"
  | "lifetime_sold_out"
  | "paddle_customer_already_linked"

const REFUSAL_STATUS: Record<StartCheckoutRefusal, number> = {
  paddle_not_configured: 503,
  already_subscribed: 409,
  lifetime_invite_only: 403,
  lifetime_offer_closed: 400,
  lifetime_sold_out: 400,
  paddle_customer_already_linked: 409,
}

export type StartCheckoutResult =
  | { ok: true; transactionId: string; trial: boolean }
  | { ok: false; error: StartCheckoutRefusal; status: number }

function refuse(error: StartCheckoutRefusal): StartCheckoutResult {
  return { ok: false, error, status: REFUSAL_STATUS[error] }
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === "P2002"
  )
}

/**
 * Opens a Paddle checkout transaction for the user: access check, lifetime
 * invite/offer/seat rules, trial choice, and the server-side record that lets
 * webhooks trust `custom_data.user_id`. The caller has already authenticated
 * `userId` and validated `planKey`. Unexpected failures (database, Paddle)
 * throw; rule refusals come back as a result.
 */
export async function startCheckout(
  userId: string,
  planKey: PaddlePlanKey
): Promise<StartCheckoutResult> {
  let cfg: ReturnType<typeof getPaddleEnvConfig>
  try {
    cfg = getPaddleEnvConfig()
  } catch {
    return refuse("paddle_not_configured")
  }

  if (await isUserSuperfan(userId)) {
    return refuse("already_subscribed")
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { paddleCustomerId: true, currency: true, lifetimeInvited: true },
  })

  if (planKey === "lifetime_beta") {
    // The lifetime beta is invite-only: an admin sets `lifetimeInvited`.
    if (!user?.lifetimeInvited) return refuse("lifetime_invite_only")
    if (!isLifetimeOfferOpen()) return refuse("lifetime_offer_closed")
    if (cfg.lifetimeOfferSeatCap != null) {
      const sold = await prisma.subscription.count({
        where: {
          status: SubscriptionStatus.LIFETIME,
          planKey: "lifetime_beta",
        },
      })
      if (sold >= cfg.lifetimeOfferSeatCap) return refuse("lifetime_sold_out")
    }
  }

  // The trial is a property of the Paddle price, so eligibility picks the price.
  // Eligibility is decided here from the session user; the client cannot claim it.
  const trialPriceId = getTrialPriceIdForPlan(planKey)
  const useTrial = trialPriceId !== null && (await getTrialEligibility(userId))
  const priceId = useTrial ? trialPriceId : getPriceIdForPlan(planKey)

  const tx = await createCheckoutTransaction({
    items: [{ priceId, quantity: 1 }],
    customerId: user?.paddleCustomerId ?? undefined,
    customData: { user_id: userId },
  })

  // Webhooks attribute a transaction to a user only if it was created here.
  await prisma.paddleCheckoutTransaction.create({
    data: { transactionId: tx.id, userId },
  })

  const customerId = tx.customerId
  if (customerId && customerId !== user?.paddleCustomerId) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: { paddleCustomerId: customerId },
      })
    } catch (err) {
      // Another account already holds this Paddle customer.
      if (isUniqueViolation(err))
        return refuse("paddle_customer_already_linked")
      throw err
    }
  }

  return { ok: true, transactionId: tx.id, trial: useTrial }
}
