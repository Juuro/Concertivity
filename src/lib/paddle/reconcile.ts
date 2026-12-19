import type { Subscription as PaddleSubscription } from "@paddle/paddle-node-sdk"
import { SubscriptionStatus } from "@/generated/prisma/client"
import { prisma } from "@/lib/prisma"
import { getPaddleEnvConfig } from "./config"
import { getPaddleApi } from "./client"
import { paddleSubscriptionRemoteToSyncData } from "./subscription-sync"
import {
  reprocessWebhookEvent,
  syncSubscriptionFromPaddleData,
} from "./webhook-handler"

function mapRemoteStringToDb(s: string): SubscriptionStatus | null {
  switch (s) {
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

function validDateOrNull(value: unknown): Date | null {
  if (typeof value !== "string") return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

function remoteTrialEndsAt(remote: PaddleSubscription): Date | null {
  for (const item of remote.items ?? []) {
    if (!item.recurring) continue
    const ends = validDateOrNull(item.trialDates?.endsAt)
    if (ends) return ends
  }
  return null
}

function remoteCancelScheduledFor(remote: PaddleSubscription): Date | null {
  return remote.scheduledChange?.action === "cancel"
    ? validDateOrNull(remote.scheduledChange.effectiveAt)
    : null
}

function differs(local: Date | null | undefined, remote: Date | null) {
  return (local?.getTime() ?? null) !== (remote?.getTime() ?? null)
}

/** Processed webhook payloads are purged after this long (90 days). */
const WEBHOOK_EVENT_RETENTION_MS = 90 * 24 * 60 * 60 * 1000

export async function runPaddleReconciliation(options?: {
  maxUsers?: number
  maxDeadLetters?: number
}): Promise<{
  skipped?: boolean
  reason?: string
  usersChecked: number
  drifts: number
  deadLettersAttempted: number
}> {
  try {
    getPaddleEnvConfig()
  } catch {
    return {
      skipped: true,
      reason: "paddle_not_configured",
      usersChecked: 0,
      drifts: 0,
      deadLettersAttempted: 0,
    }
  }

  const maxUsers = options?.maxUsers ?? 25
  const maxDeadLetters = options?.maxDeadLetters ?? 10
  const paddle = getPaddleApi()

  const subs = await prisma.subscription.findMany({
    where: {
      paddleSubscriptionId: { not: null },
      NOT: { status: SubscriptionStatus.LIFETIME },
    },
    take: maxUsers,
    include: { user: { select: { id: true, paddleCustomerId: true } } },
  })

  let drifts = 0
  for (const sub of subs) {
    if (!sub.paddleSubscriptionId || !sub.user.paddleCustomerId) continue
    try {
      const remote = await paddle.subscriptions.get(sub.paddleSubscriptionId)
      const mapped = mapRemoteStringToDb(remote.status)
      const remoteTrialEnd = remoteTrialEndsAt(remote)
      const remoteCancelAt = remoteCancelScheduledFor(remote)
      const fields: string[] = []
      if (mapped && mapped !== sub.status) fields.push("status")
      if (differs(sub.trialEndsAt, remoteTrialEnd)) fields.push("trialEndsAt")
      if (differs(sub.cancelScheduledFor, remoteCancelAt))
        fields.push("cancelScheduledFor")
      if (fields.length > 0) {
        // Sync as the row's owner: the remote custom_data is not authoritative.
        // The audit row follows a successful sync, so a failing sync is not
        // logged as the same drift on every run.
        await syncSubscriptionFromPaddleData(
          paddleSubscriptionRemoteToSyncData(remote),
          { userId: sub.userId }
        )
        drifts += 1
        await prisma.adminActivity.create({
          data: {
            userId: sub.userId,
            action: "paddle_reconcile_drift",
            targetType: "subscription",
            targetId: sub.id,
            details: {
              dbStatus: sub.status,
              remoteStatus: remote.status,
              fields,
              dbTrialEndsAt: sub.trialEndsAt?.toISOString() ?? null,
              remoteTrialEndsAt: remoteTrialEnd?.toISOString() ?? null,
              dbCancelScheduledFor:
                sub.cancelScheduledFor?.toISOString() ?? null,
              remoteCancelScheduledFor: remoteCancelAt?.toISOString() ?? null,
            },
          },
        })
      }
    } catch {
      // Per-user failure is non-fatal for the cron batch.
    }
  }

  const dead = await prisma.paddleWebhookEvent.findMany({
    where: { error: { not: null }, retryCount: { lt: 8 } },
    orderBy: { createdAt: "asc" },
    take: maxDeadLetters,
  })

  let deadLettersAttempted = 0
  for (const row of dead) {
    deadLettersAttempted += 1
    try {
      await reprocessWebhookEvent(row)
    } catch {
      await prisma.paddleWebhookEvent.update({
        where: { id: row.id },
        data: {
          retryCount: { increment: 1 },
          lastRetryAt: new Date(),
        },
      })
    }
  }

  // Payloads hold customer email and name: keep events only as long as support
  // and debugging need them. Processed rows go after the window, and so do
  // dead letters that used up their retries.
  try {
    const cutoff = new Date(Date.now() - WEBHOOK_EVENT_RETENTION_MS)
    await prisma.paddleWebhookEvent.deleteMany({
      where: {
        OR: [
          { error: null, processedAt: { not: null, lt: cutoff } },
          {
            error: { not: null },
            retryCount: { gte: 8 },
            createdAt: { lt: cutoff },
          },
        ],
      },
    })
  } catch {
    // Retention is housekeeping and must not fail the cron batch.
  }

  return {
    usersChecked: subs.length,
    drifts,
    deadLettersAttempted,
  }
}
