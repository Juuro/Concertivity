// @vitest-environment node
import * as Sentry from "@sentry/nextjs"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { cancelSubscriptionForBan } from "@/lib/paddle/ban"
import { cancelSubscription, getSubscription } from "@/lib/paddle/client"

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: { subscription: { findUnique } } }))
vi.mock("@/lib/paddle/client", async (original) => ({
  rejectAfterMs: (await original<typeof import("@/lib/paddle/client")>())
    .rejectAfterMs,
  cancelSubscription: vi.fn(),
  getSubscription: vi.fn(),
}))

const BAN_END = new Date("2027-03-10T12:00:00.000Z")
const BEFORE = "2027-03-01T00:00:00.000Z"
const AFTER = "2027-04-01T00:00:00.000Z"

const remote = vi.mocked(getSubscription)
const cancel = vi.mocked(cancelSubscription)
const atPaddle = (values: object = {}) => ({
  id: "sub_1",
  status: "active",
  nextBilledAt: AFTER,
  scheduledChange: null,
  ...values,
})
const setRemote = (values?: object) =>
  remote.mockResolvedValue(atPaddle(values) as never)

/** Runs the cancellation and lets all pauses and time limits pass. */
async function run(banExpires: Date | null = null) {
  const result = cancelSubscriptionForBan("u1", banExpires)
  await vi.runAllTimersAsync()
  return result
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  findUnique.mockResolvedValue({
    status: "ACTIVE",
    paddleSubscriptionId: "sub_1",
  })
  setRemote()
  cancel.mockResolvedValue({} as never)
})

afterEach(() => {
  vi.useRealTimers()
})

describe("cancelSubscriptionForBan without a running subscription", () => {
  test.each([
    ["no subscription", null],
    ["a cancelled one", { status: "CANCELED", paddleSubscriptionId: "sub_1" }],
    ["lifetime access", { status: "LIFETIME", paddleSubscriptionId: "sub_1" }],
    ["no Paddle id", { status: "ACTIVE", paddleSubscriptionId: null }],
  ])("does not call Paddle for %s", async (_label, row) => {
    findUnique.mockResolvedValue(row)

    expect((await run()).outcome).toBe("not_needed")
    expect(remote).not.toHaveBeenCalled()
    expect(cancel).not.toHaveBeenCalled()
  })
})

const scheduledCancel = { action: "cancel", effectiveAt: AFTER }
const resumeAt = (effectiveAt: string) => ({
  status: "paused",
  nextBilledAt: null,
  scheduledChange: { action: "resume", effectiveAt },
})
const pause = (resumeAt: string | null) => ({
  nextBilledAt: null,
  scheduledChange: { action: "pause", effectiveAt: BEFORE, resumeAt },
})

describe("cancelSubscriptionForBan decision", () => {
  test.each([
    ["already cancelled", { status: "canceled" }, null],
    ["already set to cancel", { scheduledChange: scheduledCancel }, null],
    ["charged after a temporary ban", { nextBilledAt: AFTER }, BAN_END],
    [
      "paused without a resume during a temporary ban",
      { status: "paused", nextBilledAt: null },
      BAN_END,
    ],
    ["resumed after a temporary ban", resumeAt(AFTER), BAN_END],
    ["set to pause without a resume", pause(null), BAN_END],
    ["set to pause and resume after the ban", pause(AFTER), BAN_END],
  ])("leaves a subscription alone: %s", async (_label, values, banExpires) => {
    setRemote(values)

    expect(await run(banExpires)).toEqual({
      outcome: "not_needed",
      paddleSubscriptionId: "sub_1",
    })
    expect(cancel).not.toHaveBeenCalled()
  })

  test.each([
    ["active, permanent ban", {}, null],
    ["trialing, permanent ban", { status: "trialing" }, null],
    ["charged during the ban", { nextBilledAt: BEFORE }, BAN_END],
    [
      "charged as the ban ends",
      { nextBilledAt: BAN_END.toISOString() },
      BAN_END,
    ],
    ["unknown next charge", { nextBilledAt: null }, BAN_END],
    ["set to pause, permanent ban", pause(null), null],
    ["set to pause and resume during the ban", pause(BEFORE), BAN_END],
  ])("cancels at period end: %s", async (_label, values, banExpires) => {
    setRemote(values)

    expect((await run(banExpires)).outcome).toBe("scheduled")
    expect(cancel).toHaveBeenCalledExactlyOnceWith("sub_1", {
      effectiveFrom: "next_billing_period",
    })
  })

  test.each([
    ["past due, permanent ban", { status: "past_due" }, null],
    ["past due, temporary ban", { status: "past_due" }, BAN_END],
    [
      "past due and already set to cancel",
      { status: "past_due", scheduledChange: scheduledCancel },
      BAN_END,
    ],
    ["paused, permanent ban", { status: "paused", nextBilledAt: null }, null],
    ["resumed during the ban", resumeAt(BEFORE), BAN_END],
    ["resumed as the ban ends", resumeAt(BAN_END.toISOString()), BAN_END],
  ])("cancels at once: %s", async (_label, values, banExpires) => {
    setRemote(values)

    expect((await run(banExpires)).outcome).toBe("scheduled")
    expect(cancel).toHaveBeenCalledExactlyOnceWith("sub_1", {
      effectiveFrom: "immediately",
    })
  })
})

describe("cancelSubscriptionForBan failures", () => {
  test("tries a second time", async () => {
    cancel.mockRejectedValueOnce(new Error("5xx"))

    expect((await run()).outcome).toBe("scheduled")
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  test.each([
    ["scheduled", { scheduledChange: scheduledCancel }],
    ["immediate", { status: "canceled" }],
  ])("counts a %s cancellation whose reply was lost", async (_l, after) => {
    remote
      .mockResolvedValueOnce(atPaddle() as never)
      .mockResolvedValueOnce(atPaddle(after) as never)
    cancel.mockRejectedValueOnce(new Error("socket closed"))

    expect((await run()).outcome).toBe("scheduled")
    expect(cancel).toHaveBeenCalledOnce()
  })

  test("counts a slow cancellation that makes Paddle refuse the second", async () => {
    remote
      .mockResolvedValueOnce(atPaddle() as never)
      .mockResolvedValueOnce(atPaddle() as never)
      .mockResolvedValueOnce(
        atPaddle({ scheduledChange: scheduledCancel }) as never
      )
    cancel
      .mockReturnValueOnce(new Promise(() => {}))
      .mockRejectedValueOnce(new Error("already scheduled"))

    expect((await run()).outcome).toBe("scheduled")
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  test("gives up after two attempts and reports it", async () => {
    const failure = new Error("5xx")
    cancel.mockRejectedValue(failure)

    expect(await run()).toEqual({
      outcome: "failed",
      paddleSubscriptionId: "sub_1",
    })
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(Sentry.captureException).toHaveBeenCalledExactlyOnceWith(failure)
  })

  test("gives up within 8 seconds when Paddle does not answer", async () => {
    remote.mockReturnValue(new Promise(() => {}))
    const done = vi.fn()
    const result = cancelSubscriptionForBan("u1", null).then(done)

    await vi.advanceTimersByTimeAsync(8000)
    await result

    expect(done).toHaveBeenCalledWith({
      outcome: "failed",
      paddleSubscriptionId: "sub_1",
    })
    expect(remote).toHaveBeenCalledTimes(2)
  })

  test("does not cancel after giving up", async () => {
    // The read answers only after the time limit of its attempt.
    remote.mockImplementation(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(atPaddle() as never), 5000)
        )
    )

    expect((await run()).outcome).toBe("failed")
    expect(cancel).not.toHaveBeenCalled()
  })

  test.each([
    ["fails", () => Promise.reject(new Error("db down"))],
    ["hangs", () => new Promise(() => {})],
  ])("does not throw when the local read %s", async (_label, read) => {
    findUnique.mockImplementation(read)

    expect(await run()).toEqual({
      outcome: "failed",
      paddleSubscriptionId: null,
    })
    expect(Sentry.captureException).toHaveBeenCalledOnce()
  })
})
