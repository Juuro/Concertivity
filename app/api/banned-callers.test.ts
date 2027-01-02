// @vitest-environment node
// A banned user whose session is still accepted cannot change anything through
// the user routes. Admin routes are covered in admin/auth.test.ts.
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { checkUserBan } from "@/lib/ban"
import { enforceRateLimit } from "@/lib/rate-limit"
import { POST as enrichBand } from "./bands/[slug]/enrich/route"
import { POST as createBand } from "./bands/route"
import {
  DELETE as deleteConcert,
  PUT as updateConcert,
} from "./concerts/[id]/route"
import { POST as aiSearch } from "./concerts/ai-search/route"
import { POST as fromSetlist } from "./concerts/from-setlist/route"
import { POST as createConcert } from "./concerts/route"
import { POST as feedback } from "./feedback/route"
import { POST as checkout } from "./paddle/checkout/route"
import { POST as syncBilling } from "./paddle/subscription/sync/route"
import { DELETE as deleteAccount } from "./user/account/route"
import { PUT as updateProfile } from "./user/profile/route"

const { touched, db, work } = vi.hoisted(() => {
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
  // Stands for everything the routes would do after the check.
  return { touched, db, work: vi.fn() }
})

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({ checkUserBan: vi.fn(), isBanActive: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/concerts/aiSearch", () => ({
  searchConcertCandidates: work,
  buildCreateInputFromSetlist: work,
}))
vi.mock("@/lib/concerts/pagination", () => ({ getConcertsPaginated: work }))
vi.mock("@/lib/concerts/read", () => ({ getConcertById: work }))
vi.mock("@/lib/concerts/mutations/create", () => ({ createConcert: work }))
vi.mock("@/lib/concerts/mutations/update", () => ({ updateConcert: work }))
vi.mock("@/lib/concerts/mutations/delete", () => ({ deleteConcert: work }))
vi.mock("@/lib/concerts/mutations/delete-account", () => ({
  deleteUserAndConcerts: work,
}))
vi.mock("@/lib/concerts/revalidate", () => ({ revalidateConcertCaches: work }))
vi.mock("@/lib/festivals", () => ({ getOrCreateFestival: work }))
vi.mock("@/lib/bands", () => ({
  createBand: work,
  enrichBand: work,
  enrichBandData: work,
  getBandBySlugLight: work,
}))

// The body is unreadable on purpose: a 400 would mean input was looked at first.
const request = (method: string) =>
  new NextRequest("http://localhost/x", { method, body: "{" })
const context = { params: Promise.resolve({ id: "c1", slug: "tool" }) }

const handlers: [string, () => Promise<Response>][] = [
  ["band create", () => createBand(request("POST"))],
  ["band enrichment", () => enrichBand(request("POST"), context)],
  ["concert create", () => createConcert(request("POST"))],
  ["concert update", () => updateConcert(request("PUT"), context)],
  ["concert delete", () => deleteConcert(request("DELETE"), context)],
  ["AI concert search", () => aiSearch(request("POST"))],
  ["concert from setlist", () => fromSetlist(request("POST"))],
  ["checkout", () => checkout(request("POST"))],
  ["billing sync", () => syncBilling(request("POST"))],
  ["profile", () => updateProfile(request("PUT"))],
  ["account deletion", () => deleteAccount(request("DELETE"))],
  ["feedback", () => feedback(request("POST"))],
]

const outgoing = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal("fetch", outgoing)
  vi.stubEnv("ENABLE_PAYWALL", "true")
  vi.stubEnv("ENABLE_CONCERT_AI_SEARCH", "true")
  vi.mocked(getSession).mockResolvedValue({
    user: { id: "u1", banned: false },
    session: {},
  } as never)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe.each(handlers)("%s", (name, call) => {
  const expectNothingHappened = () => {
    expect(touched).not.toHaveBeenCalled()
    expect(work).not.toHaveBeenCalled()
    expect(outgoing).not.toHaveBeenCalled()
    // Feedback is limited by address, before anyone knows who is calling.
    if (name !== "feedback") expect(enforceRateLimit).not.toHaveBeenCalled()
  }

  test("refuses a banned caller although the session says otherwise", async () => {
    vi.mocked(checkUserBan).mockResolvedValue({
      banned: true,
      reason: "secret reason",
    })

    const res = await call()

    expect(res.status).toBe(403)
    expect(await res.json()).toEqual({
      error: "Your account has been suspended",
    })
    expect(checkUserBan).toHaveBeenCalledWith("u1")
    expectNothingHappened()
  })

  test("changes nothing when the ban status cannot be read", async () => {
    vi.mocked(checkUserBan).mockRejectedValue(new Error("db down"))

    expect((await call()).status).toBe(500)
    expectNothingHappened()
  })
})
