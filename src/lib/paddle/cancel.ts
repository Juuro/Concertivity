import { cancelSubscription, getSubscription } from "@/lib/paddle/client"

/** Paddle would not cancel a subscription that must not keep billing. */
export class PaddleCancelFailedError extends Error {
  constructor(cause: unknown) {
    super("paddle_cancel_failed", { cause })
    this.name = "PaddleCancelFailedError"
  }
}

async function cancelWithRetries(
  paddleSubscriptionId: string,
  attempts: number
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

async function isCanceledAtPaddle(paddleSubscriptionId: string) {
  try {
    const remote = await getSubscription(paddleSubscriptionId)
    return remote.status === "canceled"
  } catch {
    return false
  }
}

/**
 * Cancels a subscription at Paddle immediately. A subscription that is already
 * canceled counts as done (a retry after a partial run). Throws
 * `PaddleCancelFailedError` when it may still bill.
 */
export async function cancelAtPaddleOrConfirm(
  paddleSubscriptionId: string,
  attempts = 3
): Promise<void> {
  try {
    await cancelWithRetries(paddleSubscriptionId, attempts)
  } catch (cause) {
    if (!(await isCanceledAtPaddle(paddleSubscriptionId))) {
      throw new PaddleCancelFailedError(cause)
    }
  }
}
