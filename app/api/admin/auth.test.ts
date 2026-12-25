// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { GET as activity } from "./activity/route"
import { POST as enrichBand } from "./bands/[id]/enrich/route"
import { POST as bulkEnrich } from "./bands/bulk-enrich/route"
import { GET as duplicates } from "./bands/duplicates/route"
import { GET as enrichmentFailed } from "./bands/enrichment-failed/route"
import { POST as merge } from "./bands/merge/route"
import { GET as missingImages } from "./bands/missing-images/route"
import { GET as missingLastfm } from "./bands/missing-lastfm/route"
import { POST as geocode } from "./concerts/[id]/geocode/route"
import { POST as bulkGeocode } from "./concerts/bulk-geocode/route"
import { GET as missingCity } from "./concerts/missing-city/route"
import { POST as createIssue } from "./feedback/[id]/github/route"
import { POST as syncIssue } from "./feedback/[id]/github/sync/route"
import { GET as readFeedback, PATCH as triage } from "./feedback/[id]/route"
import { GET as orphanFestivals } from "./festivals/orphans/route"
import { POST as resend } from "./users/[id]/resend-verification/route"
import { GET as users } from "./users/route"

const { touched, db } = vi.hoisted(() => {
  const touched = vi.fn()
  const db = new Proxy(
    {},
    {
      get: (_target, key) => {
        touched(key)
        return undefined
      },
    }
  )
  return { touched, db }
})

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/bands", () => ({ enrichBandData: vi.fn() }))
vi.mock("@/lib/github/feedback-issues", () => ({
  createFeedbackIssue: vi.fn(),
}))
vi.mock("@/lib/github/project-v2", () => ({ linkIssueToProjectV2: vi.fn() }))
vi.mock("@/lib/github/sync-app-feedback-github", () => ({
  syncAppFeedbackGithubState: vi.fn(),
}))

// Every value here is one the handler would refuse, so an answer other than
// 401/403 would mean input was looked at before the session.
const bad = "a".repeat(201)
const query = `limit=${bad}&threshold=2&action=${bad}`
const get = () => new NextRequest(`http://localhost/x?${query}`)
const post = (method = "POST") =>
  new NextRequest("http://localhost/x", { method, body: "{" })
const context = { params: Promise.resolve({ id: bad }) }

const handlers: [string, () => Promise<Response>][] = [
  ["activity", () => activity(get())],
  ["single enrich", () => enrichBand(post(), context)],
  ["bulk enrich", () => bulkEnrich(post())],
  ["duplicates", () => duplicates(get())],
  ["failed enrichment", () => enrichmentFailed(get())],
  ["band merge", () => merge(post())],
  ["missing images", () => missingImages(get())],
  ["missing Last.fm", () => missingLastfm(get())],
  ["single geocode", () => geocode(post(), context)],
  ["bulk geocode", () => bulkGeocode(post())],
  ["missing city", () => missingCity(get())],
  ["feedback issue", () => createIssue(post(), context)],
  ["feedback sync", () => syncIssue(post(), context)],
  ["feedback read", () => readFeedback(get(), context)],
  ["feedback triage", () => triage(post("PATCH"), context)],
  ["orphan festivals", () => orphanFestivals(get())],
  ["resend verification", () => resend(post(), context)],
  ["users", () => users(get())],
]

beforeEach(() => {
  touched.mockClear()
})

describe.each(handlers)("%s access", (_name, call) => {
  test.each([
    [401, null],
    [403, { user: { id: "u2", role: "user" } }],
  ])("answers %i before looking at the input", async (status, session) => {
    vi.mocked(getSession).mockResolvedValue(session as never)
    expect((await call()).status).toBe(status)
    expect(touched).not.toHaveBeenCalled()
  })
})
