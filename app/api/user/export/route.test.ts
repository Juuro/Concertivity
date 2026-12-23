// @vitest-environment node
import * as Sentry from "@sentry/nextjs"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getSubscriptionExportData } from "@/lib/paddle/gdpr"
import { makeSession } from "@/test-utils/paddle"
import { GET } from "./route"

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => null),
}))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn() } } }))
vi.mock("@/lib/paddle/gdpr", () => ({ getSubscriptionExportData: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    userConcert: { findMany: vi.fn() },
    band: { findMany: vi.fn() },
    paddleWebhookEvent: { findMany: vi.fn() },
    appFeedback: { findMany: vi.fn() },
  },
}))

const db = vi.mocked(prisma, true)
const getSession = vi.mocked(auth.api.getSession) as unknown as ReturnType<
  typeof vi.fn
>
const subscriptionExport = vi.mocked(getSubscriptionExportData)

const USER_ID = "user_1"

function userRow(overrides: Record<string, unknown> = {}) {
  return {
    id: USER_ID,
    email: "fan@example.com",
    name: "Fan",
    username: "fan",
    isPublic: false,
    currency: "EUR",
    hideLocationPublic: true,
    hideCostPublic: true,
    paddleCustomerId: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-02-01T00:00:00Z"),
    emailVerified: true,
    includeUserIdInErrorReports: true,
    role: "user",
    lifetimeInvited: false,
    ...overrides,
  }
}

function concertRow() {
  return {
    supportingActIds: null,
    cost: null,
    notes: "great night",
    concert: {
      id: "c1",
      date: new Date("2026-03-04T20:00:00Z"),
      venue: "Arena",
      normalizedCity: "Berlin",
      latitude: 52.5,
      longitude: 13.4,
      isFestival: false,
      festival: null,
      bands: [{ isHeadliner: true, band: { name: "Band A", slug: "band-a" } }],
    },
  }
}

function feedbackRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "f1",
    category: "BUG",
    message: "Something broke",
    createdAt: new Date("2026-04-01T10:00:00Z"),
    pagePath: "/concerts",
    userAgent: "TestAgent/1.0",
    ...overrides,
  }
}

function get(format?: string) {
  const qs = format === undefined ? "" : `?format=${format}`
  return GET(new NextRequest(`http://localhost/api/user/export${qs}`))
}

async function json(res: Response) {
  return JSON.parse(await res.text()) as Record<string, unknown>
}

beforeEach(() => {
  vi.resetAllMocks()
  getSession.mockResolvedValue(makeSession({ id: USER_ID }))
  db.user.findUnique.mockResolvedValue(userRow() as never)
  db.userConcert.findMany.mockResolvedValue([concertRow()] as never)
  db.band.findMany.mockResolvedValue([] as never)
  db.paddleWebhookEvent.findMany.mockResolvedValue([] as never)
  db.appFeedback.findMany.mockResolvedValue([] as never)
  subscriptionExport.mockResolvedValue(null as never)
})

describe("GET /api/user/export", () => {
  describe("access and validation", () => {
    it("returns 401 without a session and reads nothing", async () => {
      getSession.mockResolvedValue(null)
      const res = await get()
      expect(res.status).toBe(401)
      expect(await json(res)).toEqual({ error: "Unauthorized" })
      expect(db.user.findUnique).not.toHaveBeenCalled()
      expect(db.appFeedback.findMany).not.toHaveBeenCalled()
    })

    it("returns 400 for an unknown format", async () => {
      const res = await get("xml")
      expect(res.status).toBe(400)
      expect(await json(res)).toEqual({
        error: "Invalid format. Use json or csv.",
      })
    })

    it("returns 404 when the session user no longer exists", async () => {
      db.user.findUnique.mockResolvedValue(null)
      const res = await get()
      expect(res.status).toBe(404)
      expect(await json(res)).toEqual({ error: "User not found" })
    })
  })

  describe("CSV", () => {
    it("is concert-only, unchanged, and scoped to the caller", async () => {
      const res = await get("csv")
      expect(res.status).toBe(200)
      expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8")
      const lines = (await res.text()).split("\n")
      expect(lines).toHaveLength(2)
      expect(lines[0]).toBe(
        [
          "Date",
          "Venue",
          "City",
          "Latitude",
          "Longitude",
          "Is Festival",
          "Festival Name",
          "Headliners",
          "Supporting Acts",
          "Cost",
          "Currency",
          "Notes",
        ]
          .map((c) => `"${c}"`)
          .join(",")
      )
      expect(lines[1]).toContain('"Arena"')
      expect(lines.join("\n")).not.toMatch(/feedback/i)
      expect(db.userConcert.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: USER_ID } })
      )
      expect(db.appFeedback.findMany).not.toHaveBeenCalled()
    })
  })

  describe("concert details", () => {
    function richConcertRow() {
      const base = concertRow()
      return {
        ...base,
        cost: { toString: () => "42.50" },
        supportingActIds: [
          { bandId: "b2", sortOrder: 2 },
          { bandId: "b1", sortOrder: 1 },
          { bandId: "gone", sortOrder: 3 },
        ],
        concert: {
          ...base.concert,
          isFestival: true,
          festival: {
            name: "Fest",
            slug: "fest",
            url: "https://fest.example",
          },
        },
      }
    }

    beforeEach(() => {
      db.userConcert.findMany.mockResolvedValue([richConcertRow()] as never)
      db.band.findMany.mockResolvedValue([
        { id: "b1", name: "Opener", slug: "opener" },
        { id: "b2", name: "Second", slug: "second" },
      ] as never)
    })

    it("resolves supporting acts in order, festival and cost in JSON", async () => {
      const body = await json(await get("json"))
      const concert = (body.concerts as Record<string, unknown>[])[0]
      expect(concert.supportingActs).toEqual([
        { bandId: "b1", name: "Opener", slug: "opener", sortOrder: 1 },
        { bandId: "b2", name: "Second", slug: "second", sortOrder: 2 },
        { bandId: "gone", name: null, slug: null, sortOrder: 3 },
      ])
      expect(concert.festival).toEqual({
        name: "Fest",
        slug: "fest",
        url: "https://fest.example",
      })
      expect(concert.cost).toBe("42.50")
      expect(db.band.findMany).toHaveBeenCalledTimes(1)
    })

    it("writes supporting acts, festival and cost into the CSV row", async () => {
      const text = await (await get("csv")).text()
      const row = text.split("\n")[1]
      expect(row).toContain('"Opener; Second; gone"')
      expect(row).toContain('"Fest"')
      expect(row).toContain('"42.50"')
      expect(row).toContain('"Yes"')
    })
  })

  it("returns 500 and reports to Sentry when a read fails", async () => {
    const err = new Error("db down")
    db.userConcert.findMany.mockRejectedValue(err)
    vi.spyOn(console, "error").mockImplementation(() => {})
    const res = await get("json")
    expect(res.status).toBe(500)
    expect(await json(res)).toEqual({ error: "Failed to export data" })
    expect(Sentry.captureException).toHaveBeenCalledWith(err)
  })

  describe("JSON feedback (US1)", () => {
    it("lists the caller's feedback with user-visible fields only", async () => {
      db.appFeedback.findMany.mockResolvedValue([
        feedbackRow(),
        feedbackRow({ id: "f2", category: "FEATURE", message: "More please" }),
      ] as never)

      const res = await get("json")
      expect(res.status).toBe(200)
      const body = await json(res)
      const feedback = body.feedback as Record<string, unknown>[]
      expect(feedback).toHaveLength(2)
      expect(Object.keys(feedback[0]).sort()).toEqual(
        [
          "category",
          "createdAt",
          "id",
          "message",
          "pagePath",
          "userAgent",
        ].sort()
      )
      expect(feedback[0].createdAt).toBe("2026-04-01T10:00:00.000Z")
    })

    it("queries only the caller's rows with an allow-list select", async () => {
      await get("json")
      expect(db.appFeedback.findMany).toHaveBeenCalledTimes(1)
      const args = db.appFeedback.findMany.mock.calls[0][0] as {
        where: unknown
        orderBy: unknown
        select: Record<string, boolean>
      }
      expect(args.where).toEqual({ userId: USER_ID })
      expect(args.orderBy).toEqual({ createdAt: "desc" })
      expect(Object.keys(args.select).sort()).toEqual(
        [
          "category",
          "createdAt",
          "id",
          "message",
          "pagePath",
          "userAgent",
        ].sort()
      )
    })

    it("never serialises triage fields even if the row carries them", async () => {
      db.appFeedback.findMany.mockResolvedValue([
        feedbackRow({
          internalNotes: "SECRET-NOTE",
          ownerUserId: "admin_9",
          triageStatus: "TRIAGED",
          priority: "P1",
          tags: ["x"],
          githubIssueUrl: "https://github.com/o/r/issues/1",
        }),
      ] as never)

      const text = await (await get("json")).text()
      for (const key of [
        "internalNotes",
        "ownerUserId",
        "triageStatus",
        "priority",
        "tags",
        "githubIssueUrl",
        "SECRET-NOTE",
        "admin_9",
      ]) {
        expect(text).not.toContain(key)
      }
    })

    it("returns an empty list when the user has no feedback", async () => {
      const body = await json(await get("json"))
      expect(body.feedback).toEqual([])
    })

    it("does not leak another user's feedback", async () => {
      const all = [
        { ...feedbackRow({ message: "mine" }), userId: USER_ID },
        { ...feedbackRow({ id: "f9", message: "theirs" }), userId: "user_2" },
      ]
      db.appFeedback.findMany.mockImplementation((async (args: {
        where: { userId: string }
      }) =>
        all
          .filter((r) => r.userId === args.where.userId)
          .map(({ userId, ...rest }) => {
            void userId
            return rest
          })) as never)

      const text = await (await get("json")).text()
      expect(text).toContain("mine")
      expect(text).not.toContain("theirs")
    })

    it("round-trips awkward message text unchanged", async () => {
      const message = 'He said "hi"\nÜber 🎸'
      db.appFeedback.findMany.mockResolvedValue([
        feedbackRow({ message }),
      ] as never)
      const body = await json(await get("json"))
      expect((body.feedback as { message: string }[])[0].message).toBe(message)
    })
  })

  describe("JSON profile (US2)", () => {
    it("includes the status and preference fields", async () => {
      db.user.findUnique.mockResolvedValue(
        userRow({
          emailVerified: true,
          includeUserIdInErrorReports: false,
          role: "admin",
          lifetimeInvited: true,
        }) as never
      )

      const body = await json(await get("json"))
      expect(body.user).toMatchObject({
        emailVerified: true,
        includeUserIdInErrorReports: false,
        role: "admin",
        lifetimeInvited: true,
      })
    })

    it("selects only the caller's row and omits ban, image and credentials", async () => {
      const text = await (await get("json")).text()
      const args = db.user.findUnique.mock.calls[0][0] as {
        where: unknown
        select: Record<string, boolean>
      }
      expect(args.where).toEqual({ id: USER_ID })
      for (const key of [
        "emailVerified",
        "includeUserIdInErrorReports",
        "role",
        "lifetimeInvited",
      ]) {
        expect(args.select[key]).toBe(true)
      }
      for (const key of ["banned", "banReason", "banExpires", "image"]) {
        expect(args.select).not.toHaveProperty(key)
      }
      for (const key of ['"accounts"', '"sessions"', "password", "token"]) {
        expect(text).not.toContain(key)
      }
    })
  })

  describe("JSON billing events (US3)", () => {
    it("exports recent redacted events under recentBillingEvents", async () => {
      db.user.findUnique.mockResolvedValue(
        userRow({ paddleCustomerId: "ctm_1" }) as never
      )
      db.paddleWebhookEvent.findMany.mockResolvedValue([
        {
          id: "evt_1",
          eventType: "subscription.created",
          createdAt: new Date("2026-05-01T00:00:00Z"),
          payload: { data: { billing_details: { secret: "x" }, id: "sub_1" } },
        },
      ] as never)

      const res = await get("json")
      const text = await res.clone().text()
      const body = await json(res)
      expect(text).not.toContain("paddleWebhookSample")
      expect(body.recentBillingEvents).toEqual([
        {
          id: "evt_1",
          eventType: "subscription.created",
          createdAt: "2026-05-01T00:00:00.000Z",
          payload: { data: { billing_details: "[redacted]", id: "sub_1" } },
        },
      ])
      expect(db.paddleWebhookEvent.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { customerId: "ctm_1" },
          take: 10,
        })
      )
    })

    it("returns an empty list and skips the query without a Paddle customer", async () => {
      const body = await json(await get("json"))
      expect(body.recentBillingEvents).toEqual([])
      expect(db.paddleWebhookEvent.findMany).not.toHaveBeenCalled()
    })
  })
})
