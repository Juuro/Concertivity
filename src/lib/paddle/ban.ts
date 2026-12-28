import * as Sentry from "@sentry/nextjs"
import { SubscriptionStatus } from "@/generated/prisma/client"
import {
  cancelSubscription,
  getSubscription,
  rejectAfterMs,
} from "@/lib/paddle/client"
import { prisma } from "@/lib/prisma"

const ATTEMPTS = 2
const ATTEMPT_LIMIT_MS = 3000
const PAUSE_MS = 500
const LOCAL_READ_LIMIT_MS = 1500

export interface BanCancellation {
  outcome: "not_needed" | "scheduled" | "failed"
  paddleSubscriptionId: string | null
}

type RemoteSubscription = Awaited<ReturnType<typeof getSubscription>>
type AttemptState = { cancelSent: boolean; expired: boolean }
type EffectiveFrom = "immediately" | "next_billing_period"

function isWithinBan(date: string | null | undefined, banExpires: Date | null) {
  if (!banExpires) return true
  return !!date && new Date(date) <= banExpires
}

/** When to cancel so that nothing is charged during the ban, or null. */
function cancellationFor(
  remote: RemoteSubscription,
  banExpires: Date | null
): EffectiveFrom | null {
  const change = remote.scheduledChange
  if (remote.status === "canceled") return null
  // Paddle keeps retrying the failed charge until the subscription ends, even
  // if a cancellation is already scheduled.
  if (remote.status === "past_due") return "immediately"
  if (change?.action === "cancel") return null
  if (remote.status === "paused") {
    // Charges nothing until it resumes. Paddle can only cancel it at once.
    const resumesAt = change?.action === "resume" ? change.effectiveAt : null
    return isWithinBan(resumesAt, banExpires) ? "immediately" : null
  }
  if (change?.action === "pause") {
    // The pause starts before the next charge, so only a resume can charge.
    return isWithinBan(change.resumeAt, banExpires)
      ? "next_billing_period"
      : null
  }
  return !remote.nextBilledAt || isWithinBan(remote.nextBilledAt, banExpires)
    ? "next_billing_period"
    : null
}

/** Reads the subscription at Paddle and cancels it if needed. */
async function attempt(
  paddleSubscriptionId: string,
  banExpires: Date | null,
  state: AttemptState
): Promise<BanCancellation["outcome"]> {
  const remote = await getSubscription(paddleSubscriptionId)
  const effectiveFrom = cancellationFor(remote, banExpires)
  // An earlier attempt may have gone through although its reply was lost.
  if (!effectiveFrom) return state.cancelSent ? "scheduled" : "not_needed"
  // The caller has already moved on; do not act behind its back.
  if (state.expired) return "failed"

  state.cancelSent = true
  try {
    await cancelSubscription(paddleSubscriptionId, { effectiveFrom })
  } catch (error) {
    // Paddle refuses a second cancellation, for example when the one from a
    // timed-out attempt arrives first. Then nothing is left to cancel.
    const now = await getSubscription(paddleSubscriptionId)
    if (cancellationFor(now, banExpires)) throw error
  }
  return "scheduled"
}

async function cancelWithRetry(
  paddleSubscriptionId: string,
  banExpires: Date | null
): Promise<BanCancellation["outcome"]> {
  let cancelSent = false
  let lastError: unknown
  for (let i = 0; i < ATTEMPTS; i++) {
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
    const state: AttemptState = { cancelSent, expired: false }
    try {
      return await Promise.race([
        attempt(paddleSubscriptionId, banExpires, state),
        rejectAfterMs(ATTEMPT_LIMIT_MS),
      ])
    } catch (error) {
      lastError = error
      state.expired = true
      cancelSent = state.cancelSent
    }
  }
  throw lastError
}

/**
 * Cancels a banned user's subscription if it would charge them during the ban.
 * A permanent ban has no `banExpires`. Never throws and takes at most 8 seconds,
 * because the ban must not depend on Paddle. The local row is left to Paddle's
 * webhook. It does not check ENABLE_PAYWALL: Paddle keeps charging an existing
 * subscription when the flag is off.
 */
export async function cancelSubscriptionForBan(
  userId: string,
  banExpires: Date | null
): Promise<BanCancellation> {
  let paddleSubscriptionId: string | null = null
  try {
    const local = await Promise.race([
      prisma.subscription.findUnique({
        where: { userId },
        select: { status: true, paddleSubscriptionId: true },
      }),
      rejectAfterMs(LOCAL_READ_LIMIT_MS),
    ])
    if (
      !local?.paddleSubscriptionId ||
      local.status === SubscriptionStatus.CANCELED ||
      local.status === SubscriptionStatus.LIFETIME
    ) {
      return { outcome: "not_needed", paddleSubscriptionId: null }
    }

    paddleSubscriptionId = local.paddleSubscriptionId
    const outcome = await cancelWithRetry(paddleSubscriptionId, banExpires)
    return { outcome, paddleSubscriptionId }
  } catch (error) {
    Sentry.captureException(error)
    return { outcome: "failed", paddleSubscriptionId }
  }
}
