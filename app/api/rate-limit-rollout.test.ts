// @vitest-environment node
/** Spec 009: every rolled-out route has a served and a refused case. */
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import * as bandBySlug from "./bands/[slug]/route"
import * as enrich from "./bands/[slug]/enrich/route"
import * as orphans from "./bands/orphans/route"
import * as bands from "./bands/route"
import * as bandSearch from "./bands/search/route"
import * as bandValidate from "./bands/validate/route"
import * as concertById from "./concerts/[id]/route"
import * as concerts from "./concerts/route"
import * as festivalSearch from "./festivals/search/route"
import * as festivalValidate from "./festivals/validate/route"
import * as account from "./user/account/route"
import * as dataExport from "./user/export/route"
import * as profile from "./user/profile/route"

/** `work` stands for every database write, read or third-party call. */
const { enforce, session, work } = vi.hoisted(() => ({
  enforce: vi.fn(),
  session: vi.fn(),
  work: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: enforce }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: session, signOut: vi.fn() } },
  getSession: session,
}))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => {
  const model = new Proxy({}, { get: () => work })
  return {
    prisma: new Proxy(
      {},
      { get: (_, key) => (key === "$transaction" ? work : model) }
    ),
  }
})
vi.mock("@/lib/bands", () => ({
  createBand: work,
  updateBand: work,
  enrichBandData: work,
  enrichBand: work,
  getBandBySlugLight: work,
  findBandByName: vi.fn(async () => null),
  freeBandSlug: vi.fn(async () => "free-slug"),
}))
vi.mock("@/lib/bandSearchMerge", () => ({ searchBandsWithSuggestions: work }))
vi.mock("@/lib/festivals", () => ({
  searchFestivals: work,
  getOrCreateFestival: work,
}))
vi.mock("@/lib/concerts/mutations/create", () => ({ createConcert: work }))
vi.mock("@/lib/concerts/mutations/update", () => ({ updateConcert: work }))
vi.mock("@/lib/concerts/mutations/delete", () => ({ deleteConcert: work }))
vi.mock("@/lib/concerts/mutations/delete-account", () => ({
  deleteUserAndConcerts: work,
}))
vi.mock("@/lib/concerts/pagination", () => ({ getConcertsPaginated: work }))
vi.mock("@/lib/concerts/read", () => ({ getConcertById: work }))
vi.mock("@/lib/concerts/revalidate", () => ({
  revalidateConcertCaches: vi.fn(),
}))
vi.mock("@/utils/musicbrainz", () => ({
  searchMusicBrainzArtist: work,
  searchMusicBrainzEvent: work,
}))
vi.mock("@/lib/paddle/gdpr", () => ({
  erasePaddleDataForUser: work,
  getSubscriptionExportData: work,
  PaddleCancelFailedError: class extends Error {},
}))

const USER = { id: "user-1", role: "admin" }
const slug = { params: Promise.resolve({ slug: "tool" }) }
const id = { params: Promise.resolve({ id: "c1" }) }

function request(path: string, method = "GET", body?: unknown) {
  return new NextRequest(`http://localhost${path}`, {
    method,
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

interface Case {
  name: string
  group: string
  /** Whether the call is counted against the signed-in user. */
  byUser: boolean
  /** Route-specific overrides on top of the group. */
  override?: object
  call: () => Promise<Response>
}

const concert = { date: "2026-06-01", venue: "v", latitude: 1, longitude: 1 }

const CASES: Case[] = [
  {
    name: "GET bands/search",
    group: "external-cost",
    byUser: true,
    override: { scope: "band-search", user: { max: 60, window: "60 s" } },
    call: () => bandSearch.GET(request("/api/bands/search?q=tool")),
  },
  {
    name: "GET festivals/search",
    group: "public-read",
    byUser: false,
    call: () => festivalSearch.GET(request("/api/festivals/search?q=roc")),
  },
  {
    name: "GET concerts",
    group: "public-read",
    byUser: false,
    call: () => concerts.GET(request("/api/concerts?userOnly=true")),
  },
  {
    name: "GET bands/validate",
    group: "public-read",
    byUser: false,
    call: () => bandValidate.GET(request("/api/bands/validate?name=tool")),
  },
  {
    name: "GET festivals/validate",
    group: "public-read",
    byUser: false,
    call: () =>
      festivalValidate.GET(request("/api/festivals/validate?name=roc")),
  },
  {
    name: "POST bands",
    group: "mutation",
    byUser: true,
    call: () => bands.POST(request("/api/bands", "POST", { name: "Tool" })),
  },
  {
    name: "POST bands/[slug]/enrich",
    group: "external-cost",
    byUser: true,
    call: () => enrich.POST(request("/api/bands/tool/enrich", "POST"), slug),
  },
  {
    name: "PUT bands/[slug]",
    group: "mutation",
    byUser: true,
    call: () =>
      bandBySlug.PUT(request("/api/bands/tool", "PUT", { name: "Tool" }), slug),
  },
  {
    name: "DELETE bands/orphans",
    group: "mutation",
    byUser: true,
    call: () => orphans.DELETE(request("/api/bands/orphans", "DELETE")),
  },
  {
    name: "POST concerts",
    group: "mutation",
    byUser: true,
    call: () => concerts.POST(request("/api/concerts", "POST", concert)),
  },
  {
    name: "GET concerts/[id]",
    group: "mutation",
    byUser: true,
    call: () => concertById.GET(request("/api/concerts/c1"), id),
  },
  {
    name: "PUT concerts/[id]",
    group: "mutation",
    byUser: true,
    call: () =>
      concertById.PUT(request("/api/concerts/c1", "PUT", concert), id),
  },
  {
    name: "DELETE concerts/[id]",
    group: "mutation",
    byUser: true,
    call: () => concertById.DELETE(request("/api/concerts/c1", "DELETE"), id),
  },
  {
    name: "PUT user/profile",
    group: "mutation",
    byUser: true,
    call: () =>
      profile.PUT(request("/api/user/profile", "PUT", { isPublic: true })),
  },
  {
    name: "DELETE user/account",
    group: "mutation",
    byUser: true,
    call: () => account.DELETE(request("/api/user/account", "DELETE")),
  },
  {
    name: "GET user/export",
    group: "mutation",
    byUser: true,
    call: () => dataExport.GET(request("/api/user/export")),
  },
]

const SESSION_ONLY = CASES.filter(
  (c) =>
    !["GET bands/search", "GET festivals/search", "GET concerts"].includes(
      c.name
    )
)

const limited = () =>
  Response.json(
    { error: "rate_limited", retryAfterSeconds: 60 },
    { status: 429, headers: { "Retry-After": "60" } }
  )

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  session.mockResolvedValue({ user: USER })
  work.mockResolvedValue([])
  enforce.mockResolvedValue(null)
})

describe.each(CASES)("$name", ({ group, byUser, override, call }) => {
  it(`is served within the ${group} limit`, async () => {
    const res = await call()
    expect(res.status).not.toBe(429)
    expect(enforce).toHaveBeenCalledTimes(1)
    expect(enforce).toHaveBeenCalledWith(
      expect.anything(),
      byUser ? { group, userId: USER.id, ...override } : { group }
    )
    expect(work).toHaveBeenCalled()
  })

  it("is refused without doing any work", async () => {
    const response = limited()
    enforce.mockResolvedValue(response)
    expect(await call()).toBe(response)
    expect(work).not.toHaveBeenCalled()
  })
})

describe.each(SESSION_ONLY)("$name without a session", ({ call }) => {
  it("answers 401 and consumes no allowance", async () => {
    session.mockResolvedValue(null)
    expect((await call()).status).toBe(401)
    expect(enforce).not.toHaveBeenCalled()
  })
})

describe("GET bands/search", () => {
  it("does not count a query too short to search", async () => {
    await bandSearch.GET(request("/api/bands/search?q=t"))
    expect(enforce).not.toHaveBeenCalled()
  })
})
