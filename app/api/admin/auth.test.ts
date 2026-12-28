// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { checkUserBan } from "@/lib/ban"
import { DELETE as deleteBand } from "./bands/[id]/route"
import { GET as activity } from "./activity/route"
import { POST as enrichBand } from "./bands/[id]/enrich/route"
import { POST as bulkEnrich } from "./bands/bulk-enrich/route"
import { GET as duplicates } from "./bands/duplicates/route"
import { GET as enrichmentFailed } from "./bands/enrichment-failed/route"
import { POST as merge } from "./bands/merge/route"
import { GET as missingImages } from "./bands/missing-images/route"
import { GET as missingGenres } from "./bands/missing-genres/route"
import { POST as geocode } from "./concerts/[id]/geocode/route"
import { POST as bulkGeocode } from "./concerts/bulk-geocode/route"
import { GET as missingCity } from "./concerts/missing-city/route"
import { POST as createIssue } from "./feedback/[id]/github/route"
import { POST as syncIssue } from "./feedback/[id]/github/sync/route"
import { GET as readFeedback, PATCH as triage } from "./feedback/[id]/route"
import {
  DELETE as deleteFestivals,
  GET as orphanFestivals,
} from "./festivals/orphans/route"
import { POST as migrateConcerts } from "./migrate-shared-concerts/route"
import { DELETE as unban, POST as ban } from "./users/[id]/ban/route"
import { POST as resend } from "./users/[id]/resend-verification/route"
import { POST as cleanupBans } from "./users/cleanup-expired-bans/route"
import { GET as users } from "./users/route"
import { PUT as updateBand } from "../bands/[slug]/route"
import { DELETE as deleteOrphanBands } from "../bands/orphans/route"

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
vi.mock("@/lib/ban", () => ({
  checkUserBan: vi.fn(),
  isBanActive: vi.fn(),
  banUser: vi.fn(),
}))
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
const context = { params: Promise.resolve({ id: bad, slug: bad }) }

const reading: [string, () => Promise<Response>][] = [
  ["activity", () => activity(get())],
  ["duplicates", () => duplicates(get())],
  ["failed enrichment", () => enrichmentFailed(get())],
  ["missing images", () => missingImages(get())],
  ["missing genres", () => missingGenres(get())],
  ["missing city", () => missingCity(get())],
  ["feedback read", () => readFeedback(get(), context)],
  ["orphan festivals", () => orphanFestivals(get())],
  ["users", () => users(get())],
]

const changing: [string, () => Promise<Response>][] = [
  ["band edit", () => updateBand(post("PUT"), context)],
  ["band delete", () => deleteBand(post("DELETE"), context)],
  ["orphan band delete", () => deleteOrphanBands(post("DELETE"))],
  ["single enrich", () => enrichBand(post(), context)],
  ["bulk enrich", () => bulkEnrich(post())],
  ["band merge", () => merge(post())],
  ["single geocode", () => geocode(post(), context)],
  ["bulk geocode", () => bulkGeocode(post())],
  ["concert migration", () => migrateConcerts(post())],
  ["feedback issue", () => createIssue(post(), context)],
  ["feedback sync", () => syncIssue(post(), context)],
  ["feedback triage", () => triage(post("PATCH"), context)],
  ["orphan festival delete", () => deleteFestivals(post("DELETE"))],
  ["ban", () => ban(post(), context)],
  ["unban", () => unban(post("DELETE"), context)],
  ["resend verification", () => resend(post(), context)],
]

beforeEach(() => {
  touched.mockClear()
  vi.mocked(checkUserBan).mockReset().mockResolvedValue({ banned: false })
})

describe.each([...reading, ...changing])("%s access", (_name, call) => {
  test.each([
    [401, null],
    [403, { user: { id: "u2", role: "user" } }],
  ])("answers %i before looking at the input", async (status, session) => {
    vi.mocked(getSession).mockResolvedValue(session as never)
    expect((await call()).status).toBe(status)
    expect(touched).not.toHaveBeenCalled()
  })
})

describe("cleanup of expired bans access", () => {
  test.each([null, { user: { id: "u2", role: "user" } }])(
    "answers 401 to %o",
    async (session) => {
      vi.mocked(getSession).mockResolvedValue(session as never)
      expect((await cleanupBans()).status).toBe(401)
      expect(touched).not.toHaveBeenCalled()
    }
  )
})

describe.each([...changing, ["cleanup of expired bans", cleanupBans] as const])(
  "%s by a banned admin",
  (_name, call) => {
    test("is refused before looking at the input", async () => {
      vi.mocked(getSession).mockResolvedValue({
        user: { id: bad, role: "admin", banned: false },
      } as never)
      vi.mocked(checkUserBan).mockResolvedValue({ banned: true, reason: "x" })

      const res = await call()

      expect(res.status).toBe(403)
      expect(await res.json()).toEqual({
        error: "Your account has been suspended",
      })
      expect(touched).not.toHaveBeenCalled()
    })
  }
)
