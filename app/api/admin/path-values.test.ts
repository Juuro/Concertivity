// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { POST as bandEnrich } from "../bands/[slug]/enrich/route"
import { POST as geocode } from "./concerts/[id]/geocode/route"
import { POST as createIssue } from "./feedback/[id]/github/route"
import { POST as syncIssue } from "./feedback/[id]/github/sync/route"
import { GET as readFeedback, PATCH as triage } from "./feedback/[id]/route"
import { POST as resend } from "./users/[id]/resend-verification/route"

const db = vi.hoisted(() => ({
  appFeedback: { findUnique: vi.fn(), update: vi.fn() },
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  concert: { findUnique: vi.fn() },
  band: { findUnique: vi.fn() },
  adminActivity: { create: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn(async () => ({ user: { id: "u1" } })) } },
  getSession: vi.fn(),
}))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/github/feedback-issues", () => ({
  createFeedbackIssue: vi.fn(),
}))
vi.mock("@/lib/github/project-v2", () => ({ linkIssueToProjectV2: vi.fn() }))
vi.mock("@/lib/github/sync-app-feedback-github", () => ({
  syncAppFeedbackGithubState: vi.fn(),
}))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/utils/data", () => ({ getGeocodingData: vi.fn() }))
vi.mock("@/utils/musicbrainz", () => ({
  getArtistImageUrl: vi.fn(),
  getArtistWebsiteUrl: vi.fn(),
}))

const admin = { user: { id: "admin1", role: "admin" } }
const user = { user: { id: "u2", role: "user" } }

const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method,
    body:
      body === undefined || typeof body === "string"
        ? (body as string | undefined)
        : JSON.stringify(body),
  })
const context = (id: string) => ({ params: Promise.resolve({ id }) })
const longId = "a".repeat(65)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
})

describe("over-long path values answer like unknown records", () => {
  test.each([
    [
      "resend verification",
      () => resend(request("/x", "POST"), context(longId)),
    ],
    ["concert geocode", () => geocode(request("/x", "POST"), context(longId))],
    [
      "feedback read",
      () => readFeedback(request("/x", "GET"), context(longId)),
    ],
    [
      "feedback triage",
      () => triage(request("/x", "PATCH", {}), context(longId)),
    ],
    [
      "feedback issue",
      () => createIssue(request("/x", "POST", {}), context(longId)),
    ],
    ["feedback sync", () => syncIssue(request("/x", "POST"), context(longId))],
  ])("%s", async (_label, call) => {
    expect((await call()).status).toBe(404)
    expect(db.appFeedback.findUnique).not.toHaveBeenCalled()
    expect(db.user.findUnique).not.toHaveBeenCalled()
    expect(db.concert.findUnique).not.toHaveBeenCalled()
  })

  test("band enrichment by slug", async () => {
    const res = await bandEnrich(request("/x", "POST"), {
      params: Promise.resolve({ slug: "a".repeat(401) }),
    })
    expect(res.status).toBe(404)
    expect(db.band.findUnique).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })
})
