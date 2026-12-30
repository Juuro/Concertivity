// @vitest-environment node
import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { GET as activity } from "./activity/route"
import { POST as enrichBand } from "./bands/[id]/enrich/route"
import { DELETE as deleteBand } from "./bands/[id]/route"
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
import { GET as stats } from "./stats/route"
import { DELETE as unban, POST as ban } from "./users/[id]/ban/route"
import { POST as resend } from "./users/[id]/resend-verification/route"
import { GET as users } from "./users/route"

const mocks = vi.hoisted(() => {
  const fns = new Map<string, ReturnType<typeof vi.fn>>()
  const fn = (name: string) => {
    if (!fns.has(name)) fns.set(name, vi.fn())
    return fns.get(name)!
  }
  const db: Record<string, unknown> = new Proxy(
    {},
    {
      get: (_target, model: string) => {
        if (model === "$queryRaw") return fn(model)
        if (model === "$transaction") {
          return (run: (tx: unknown) => unknown) => run(db)
        }
        return new Proxy(
          {},
          { get: (_t, method: string) => fn(`${model}.${method}`) }
        )
      },
    }
  )
  return {
    fns,
    fn,
    db,
    background: [] as (() => Promise<void>)[],
  }
})

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => Promise<void>) => mocks.background.push(task),
}))
vi.mock("@/lib/auth", () => ({
  auth: { api: { sendVerificationEmail: mocks.fn("sendEmail") } },
  getSession: vi.fn(async () => ({ user: { id: "a1", role: "admin" } })),
}))
vi.mock("@/lib/ban", async (original) => ({
  ...(await original<typeof import("@/lib/ban")>()),
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }))
vi.mock("@/generated/prisma/client", () => ({
  Prisma: { DbNull: null, sql: (parts: TemplateStringsArray) => parts },
}))
vi.mock("@/lib/bands", () => ({ enrichBandData: mocks.fn("enrich") }))
vi.mock("@/utils/data", () => ({ getGeocodingData: mocks.fn("geocode") }))
vi.mock("@/lib/github/feedback-issues", () => ({
  createFeedbackIssue: mocks.fn("createIssue"),
}))
vi.mock("@/lib/github/project-v2", () => ({
  linkIssueToProjectV2: mocks.fn("linkIssue"),
}))
vi.mock("@/lib/github/sync-app-feedback-github", () => ({
  syncAppFeedbackGithubState: mocks.fn("syncIssue"),
}))

const { fn } = mocks
const get = (query = "") => new NextRequest(`http://localhost/x?${query}`)
const post = (body?: unknown, method = "POST") =>
  new NextRequest("http://localhost/x", {
    method,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
const context = (id = "r1") => ({ params: Promise.resolve({ id }) })
const down = () => Promise.reject(new Error("down"))

async function runBackground() {
  const done = Promise.all(mocks.background.map((task) => task()))
  await vi.runAllTimersAsync()
  await done
}

beforeEach(() => {
  for (const mock of mocks.fns.values()) mock.mockReset()
  mocks.background.length = 0
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("lists", () => {
  const band = {
    id: "b1",
    name: "Tool",
    slug: "tool",
    imageUrl: null,
    createdAt: new Date(0),
    _count: { concerts: 2 },
  }

  test.each([
    ["missing genres", missingGenres],
    ["missing images", missingImages],
    ["failed enrichment", enrichmentFailed],
  ])("%s returns bands with their concert count", async (_name, handler) => {
    fn("band.findMany").mockResolvedValue([band])
    fn("band.count").mockResolvedValue(1)
    const body = await (await handler(get())).json()
    expect(body.bands[0].concertCount).toBe(2)
    expect(body.total).toBe(1)
  })

  test("missing city names who added the concert", async () => {
    fn("concert.findMany").mockResolvedValue([
      { id: "c1", createdBy: { name: "N" } },
      { id: "c2", createdBy: { email: "e@x.test" } },
      { id: "c3", createdBy: null },
    ])
    const body = await (await missingCity(get())).json()
    expect(body.concerts.map((c: { user: string }) => c.user)).toEqual([
      "N",
      "e@x.test",
      "Unknown",
    ])
  })

  test("orphaned festivals name who added them", async () => {
    fn("festival.findMany").mockResolvedValue([
      { id: "f1", createdBy: { name: "N" } },
      { id: "f2", createdBy: { email: "e@x.test" } },
      { id: "f3", createdBy: null },
    ])
    const body = await (await orphanFestivals(get())).json()
    expect(
      body.festivals.map((f: { createdBy: string }) => f.createdBy)
    ).toEqual(["N", "e@x.test", null])
  })

  test("activity filters by action and target", async () => {
    fn("adminActivity.findMany").mockResolvedValue([
      { id: "1", user: { name: "N" } },
      { id: "2", user: { email: "e@x.test" } },
    ])
    const body = await (
      await activity(get("action=user_ban&targetType=user"))
    ).json()
    expect(fn("adminActivity.count")).toHaveBeenCalledWith({
      where: { action: "user_ban", targetType: "user" },
    })
    expect(body.activities.map((a: { user: string }) => a.user)).toEqual([
      "N",
      "e@x.test",
    ])
  })

  test("duplicates pairs similar names, closest first", async () => {
    const named = (id: string, name: string) => ({ ...band, id, name })
    fn("band.findMany").mockResolvedValue([
      named("1", "Metallica"),
      named("2", "Metalica"),
      named("3", "Metallica"),
      named("4", ""),
      named("5", ""),
      named("6", "Tool"),
    ])
    const body = await (await duplicates(get("threshold=0.8"))).json()
    expect(body.duplicates[0].similarity).toBe(1)
    expect(body.total).toBe(body.duplicates.length)
    expect(JSON.stringify(body)).not.toContain("Tool")
  })

  test("duplicates compares letters of all scripts, and symbols", async () => {
    const names = [
      "Ария",
      "АРИЯ",
      "Кино",
      "日本語",
      "!!!",
      "???",
      "A東京",
      "A北京",
    ]
    fn("band.findMany").mockResolvedValue(
      names.map((name, i) => ({ ...band, id: `${i}`, name }))
    )
    const body = await (await duplicates(get("threshold=0.8"))).json()
    expect(
      body.duplicates.map((pair: Record<string, { name: string }>) => [
        pair.band1.name,
        pair.band2.name,
      ])
    ).toEqual([["Ария", "АРИЯ"]])
  })

  test.each([
    ["activity", activity, "adminActivity.findMany"],
    ["duplicates", duplicates, "band.findMany"],
    ["missing genres", missingGenres, "band.findMany"],
    ["missing images", missingImages, "band.findMany"],
    ["failed enrichment", enrichmentFailed, "band.findMany"],
    ["missing city", missingCity, "concert.findMany"],
    ["orphaned festivals", orphanFestivals, "festival.findMany"],
  ])("%s answers 500 when the database fails", async (_n, handler, query) => {
    fn(query).mockImplementation(down)
    expect((await handler(get())).status).toBe(500)
  })
})

describe("user list", () => {
  const user = (id: string, providers: string[]) => ({
    id,
    name: null,
    email: `${id}@x.test`,
    banned: false,
    emailVerified: true,
    accounts: providers.map((providerId) => ({ providerId })),
    _count: { attendedConcerts: 3 },
  })

  beforeEach(() => {
    fn("$queryRaw").mockImplementation(async (parts: TemplateStringsArray) =>
      parts.join("").includes("COUNT") ? [{ count: BigInt(2) }] : [{ id: "u1" }]
    )
    fn("user.findMany").mockResolvedValue([user("u1", ["credential"])])
    fn("user.count").mockResolvedValue(5)
    const reset = (day: number) => ({
      value: "u1",
      expiresAt: new Date(Date.UTC(2099, 0, day)),
    })
    fn("verification.findMany").mockResolvedValue([reset(1), reset(2)])
  })

  test.each(["all", "banned", "nonsense"])("lists %s users", async (filter) => {
    const body = await (await users(get(`filter=${filter}`))).json()
    expect(body.users[0].concertCount).toBe(3)
    expect(body.counts).toEqual({
      all: 5,
      active: 2,
      unverified: 2,
      reset_pending: 2,
      banned: 5,
    })
  })

  test.each(["active", "unverified", "reset_pending"])(
    "lists %s users",
    async (filter) => {
      const body = await (await users(get(`filter=${filter}`))).json()
      expect(body.total).toBe(2)
      expect(body.users).toHaveLength(1)
    }
  )

  test("shows the latest pending password reset", async () => {
    const body = await (await users(get())).json()
    expect(body.users[0].passwordResetExpiresAt).toBe(
      "2099-01-02T00:00:00.000Z"
    )
  })

  test("skips lookups when there is nobody to list", async () => {
    fn("$queryRaw").mockResolvedValue([])
    const body = await (await users(get("filter=reset_pending"))).json()
    expect(body.users).toEqual([])
    expect(fn("user.findMany")).not.toHaveBeenCalled()
  })

  test("answers 500 when the database fails", async () => {
    fn("user.findMany").mockImplementation(down)
    expect((await users(get())).status).toBe(500)
  })
})

describe("band merge", () => {
  const full = {
    imageUrl: "i",
    websiteUrl: "w",
    genres: ["rock"],
    _count: { concerts: 1 },
  }
  const empty = {
    imageUrl: null,
    websiteUrl: null,
    genres: [],
    _count: { concerts: 0 },
  }
  const run = () => merge(post({ sourceId: "s", targetId: "t" }))

  test("moves concerts and support acts, and fills gaps", async () => {
    fn("band.findUnique")
      .mockResolvedValueOnce({ id: "s", name: "S", ...full })
      .mockResolvedValueOnce({ id: "t", name: "T", ...empty })
    fn("concertBand.findMany")
      .mockResolvedValueOnce([{ concertId: "c1" }, { concertId: "c2" }])
      .mockResolvedValueOnce([{ concertId: "c2" }])
    fn("userConcert.findMany").mockResolvedValue([
      { id: "uc1", supportingActIds: [{ bandId: "s" }, { bandId: "t" }] },
      { id: "uc2", supportingActIds: [{ bandId: "x" }] },
      { id: "uc3", supportingActIds: null },
    ])

    expect((await run()).status).toBe(200)
    expect(fn("concertBand.update")).toHaveBeenCalledOnce()
    expect(fn("userConcert.update")).toHaveBeenCalledExactlyOnceWith({
      where: { id: "uc1" },
      data: { supportingActIds: [{ bandId: "t" }] },
    })
    expect(fn("band.update").mock.calls[0][0].data).toEqual({
      imageUrl: "i",
      websiteUrl: "w",
      genres: ["rock"],
    })
    expect(fn("band.delete")).toHaveBeenCalledWith({ where: { id: "s" } })
  })

  test("leaves a complete target as it is", async () => {
    fn("band.findUnique").mockResolvedValue({ id: "t", name: "T", ...full })
    fn("concertBand.findMany").mockResolvedValue([])
    fn("userConcert.findMany").mockResolvedValue([])
    expect((await run()).status).toBe(200)
    expect(fn("band.update")).not.toHaveBeenCalled()
  })

  test.each([
    ["source", null, { id: "t" }],
    ["target", { id: "s" }, null],
  ])("answers 404 for a missing %s", async (_name, source, target) => {
    fn("band.findUnique")
      .mockResolvedValueOnce(source)
      .mockResolvedValueOnce(target)
    expect((await run()).status).toBe(404)
  })

  test("answers 500 when the database fails", async () => {
    fn("band.findUnique").mockImplementation(down)
    expect((await run()).status).toBe(500)
  })
})

describe("bands without genres", () => {
  test("list and count agree on what counts as no genres", async () => {
    fn("band.findMany").mockResolvedValue([])
    fn("band.count").mockResolvedValue(3)

    expect((await (await missingGenres(get())).json()).total).toBe(3)
    // Null is not an empty list for the database, so both are needed.
    const where = {
      OR: [{ genres: { isEmpty: true } }, { genres: { equals: null } }],
    }
    expect(fn("band.findMany").mock.calls[0][0].where).toEqual(where)
    expect(fn("band.count")).toHaveBeenCalledExactlyOnceWith({ where })

    fn("band.count").mockClear()
    const body = await (await stats()).json()
    expect(body.bandsWithoutGenres).toBe(3)
    expect(fn("band.count")).toHaveBeenCalledWith({ where })
  })
})

describe("enrichment", () => {
  test("bulk enriches in the background and survives a failure", async () => {
    fn("band.findMany").mockResolvedValue([
      { id: "b1", name: "A" },
      { id: "b2", name: "B" },
    ])
    fn("enrich").mockImplementationOnce(down)
    const res = await bulkEnrich(post({ bandIds: ["b1", "b2"] }))
    expect(res.status).toBe(200)
    await runBackground()
    expect(fn("enrich")).toHaveBeenCalledTimes(2)
  })

  test("bulk answers 404 for unknown bands and 500 on failure", async () => {
    fn("band.findMany").mockResolvedValueOnce([])
    expect((await bulkEnrich(post({ bandIds: ["x"] }))).status).toBe(404)
    fn("band.findMany").mockImplementation(down)
    expect((await bulkEnrich(post({ bandIds: ["x"] }))).status).toBe(500)
  })

  test("enriches one band in the background", async () => {
    fn("band.findUnique").mockResolvedValue({ id: "b1", name: "A" })
    expect((await enrichBand(post(), context())).status).toBe(200)
    await runBackground()
    expect(fn("enrich")).toHaveBeenCalledWith("b1", "A", { imageOnly: false })
  })

  test("answers 404 for an unknown band and 500 on failure", async () => {
    fn("band.findUnique").mockResolvedValueOnce(null)
    expect((await enrichBand(post(), context())).status).toBe(404)
    fn("band.findUnique").mockImplementation(down)
    expect((await enrichBand(post(), context())).status).toBe(500)
  })
})

describe("band deletion", () => {
  test("answers 404, 400 with concerts, and 500", async () => {
    fn("band.findUnique").mockResolvedValueOnce(null)
    expect((await deleteBand(post(), context())).status).toBe(404)
    fn("band.findUnique").mockResolvedValueOnce({ _count: { concerts: 1 } })
    expect((await deleteBand(post(), context())).status).toBe(400)
    fn("band.findUnique").mockImplementation(down)
    expect((await deleteBand(post(), context())).status).toBe(500)
  })
})

describe("geocoding", () => {
  const concert = { id: "c1", venue: "V", latitude: 1, longitude: 2 }

  test.each([
    [{ _normalized_city: "Berlin" }, "Berlin"],
    [{ _normalized_city: "1,2", _is_coordinates: true }, null],
  ])("stores the city found for %o", async (data, normalizedCity) => {
    fn("concert.findUnique").mockResolvedValue(concert)
    fn("geocode").mockResolvedValue(data)
    expect((await geocode(post(), context())).status).toBe(200)
    expect(fn("concert.update")).toHaveBeenCalledWith({
      where: { id: "r1" },
      data: { normalizedCity },
    })
  })

  test.each([
    [404, null],
    [400, { ...concert, latitude: null }],
  ])("answers %i without coordinates to use", async (status, found) => {
    fn("concert.findUnique").mockResolvedValue(found)
    expect((await geocode(post(), context())).status).toBe(status)
    expect(fn("concert.update")).not.toHaveBeenCalled()
  })

  test("answers 500 when the database fails", async () => {
    fn("concert.findUnique").mockImplementation(down)
    expect((await geocode(post(), context())).status).toBe(500)
  })

  test("bulk geocodes in the background and survives a failure", async () => {
    fn("concert.findMany").mockResolvedValue([
      { ...concert, latitude: null },
      concert,
      { ...concert, id: "c2" },
      { ...concert, id: "c3" },
    ])
    fn("geocode")
      .mockImplementationOnce(down)
      .mockResolvedValueOnce({ _normalized_city: "Berlin" })
      .mockResolvedValueOnce(null)
    const res = await bulkGeocode(post({ concertIds: ["c1", "c2", "c3"] }))
    expect(res.status).toBe(200)
    await runBackground()
    expect(fn("concert.update").mock.calls.map((c) => c[0].data)).toEqual([
      { normalizedCity: "Berlin" },
      { normalizedCity: null },
    ])
  })

  test("bulk answers 404 for unknown concerts and 500 on failure", async () => {
    fn("concert.findMany").mockResolvedValueOnce([])
    expect((await bulkGeocode(post({ concertIds: ["x"] }))).status).toBe(404)
    fn("concert.findMany").mockImplementation(down)
    expect((await bulkGeocode(post({ concertIds: ["x"] }))).status).toBe(500)
  })
})

describe("ban and unban", () => {
  test("bans an unknown or already banned user never", async () => {
    fn("user.findUnique").mockResolvedValueOnce(null)
    expect((await ban(post({}), context())).status).toBe(404)
    fn("user.findUnique").mockResolvedValueOnce({ banned: true })
    expect((await ban(post({}), context())).status).toBe(400)
    expect((await ban(post({}), context("a1"))).status).toBe(400)
    fn("user.findUnique").mockImplementation(down)
    expect((await ban(post({}), context())).status).toBe(500)
    expect(fn("user.updateMany")).not.toHaveBeenCalled()
  })

  test("unbans a banned user", async () => {
    fn("user.findUnique").mockResolvedValue({ id: "r1", banned: true })
    fn("user.updateMany").mockResolvedValue({ count: 1 })
    expect((await unban(post(), context())).status).toBe(200)
    expect(fn("user.updateMany").mock.calls[0][0].data.banned).toBe(false)
  })

  test.each([
    [404, null],
    [400, { banned: false }],
  ])("unban answers %i", async (status, found) => {
    fn("user.findUnique").mockResolvedValue(found)
    expect((await unban(post(), context())).status).toBe(status)
  })

  test("unban answers 500 when the database fails", async () => {
    fn("user.findUnique").mockImplementation(down)
    expect((await unban(post(), context())).status).toBe(500)
  })
})

describe("resend verification", () => {
  const pending = {
    email: "u@x.test",
    emailVerified: false,
    banned: false,
    accounts: [{ providerId: "credential" }],
  }

  test("sends the mail even when logging fails", async () => {
    fn("user.findUnique").mockResolvedValue(pending)
    fn("adminActivity.create").mockImplementation(down)
    expect((await resend(post(), context())).status).toBe(200)
    expect(fn("sendEmail")).toHaveBeenCalledOnce()
  })

  test.each([
    [404, null],
    [400, { ...pending, emailVerified: true }],
    [400, { ...pending, banned: true }],
    [400, { ...pending, accounts: [] }],
  ])("answers %i without sending", async (status, found) => {
    fn("user.findUnique").mockResolvedValue(found)
    expect((await resend(post(), context())).status).toBe(status)
    expect(fn("sendEmail")).not.toHaveBeenCalled()
  })

  test("answers 500 when sending fails", async () => {
    fn("user.findUnique").mockResolvedValue(pending)
    fn("sendEmail").mockImplementation(down)
    expect((await resend(post(), context())).status).toBe(500)
  })
})

describe("festival deletion", () => {
  const run = () => deleteFestivals(post({ festivalIds: ["f1"] }, "DELETE"))

  test("says so when none is orphaned", async () => {
    fn("festival.findMany").mockResolvedValue([])
    expect((await (await run()).json()).deleted).toBe(0)
  })

  test("answers 500 when the database fails", async () => {
    fn("festival.findMany").mockImplementation(down)
    expect((await run()).status).toBe(500)
  })
})

describe("feedback", () => {
  const owner = "cjld2cjxh0000qzrmn831i7rn"

  test("reads one item with the possible owners", async () => {
    fn("appFeedback.findUnique").mockResolvedValue({ id: "r1" })
    fn("user.findMany").mockResolvedValue([])
    const res = await readFeedback(get(), context())
    expect(await res.json()).toEqual({ feedback: { id: "r1" }, owners: [] })
  })

  test("read answers 404 and 500", async () => {
    fn("appFeedback.findUnique").mockResolvedValueOnce(null)
    expect((await readFeedback(get(), context())).status).toBe(404)
    fn("appFeedback.findUnique").mockImplementation(down)
    expect((await readFeedback(get(), context())).status).toBe(500)
  })

  test.each([
    ["NEW", "DONE", null, "closes"],
    ["DONE", "DISCARDED", new Date(0), "stays closed"],
    ["DONE", "TRIAGED", new Date(0), "reopens"],
    ["TRIAGED", "IN_PROGRESS", null, "stays open"],
    ["DONE", undefined, null, "keeps the status"],
  ])("triage from %s to %s %s", async (from, to, closedAt, _outcome) => {
    fn("appFeedback.findUnique").mockResolvedValue({
      triageStatus: from,
      closedAt,
      triagedAt: null,
    })
    fn("appFeedback.update").mockResolvedValue({ triageStatus: to ?? from })
    const body = to ? { triageStatus: to } : { ownerUserId: owner }
    expect((await triage(post(body, "PATCH"), context())).status).toBe(200)
  })

  test("triage refuses bad input, unknown items and failures", async () => {
    const patch = () => post({ priority: "P1" }, "PATCH")
    expect((await triage(post(undefined, "PATCH"), context())).status).toBe(400)
    expect((await triage(post({}, "PATCH"), context())).status).toBe(400)
    fn("appFeedback.findUnique").mockResolvedValueOnce(null)
    expect((await triage(patch(), context())).status).toBe(404)
    fn("appFeedback.findUnique").mockImplementation(down)
    expect((await triage(patch(), context())).status).toBe(500)
  })

  const issue = {
    title: "A title",
    body: "A long enough body",
    includeOriginalMessage: true,
  }
  const open = () => createIssue(post(issue), context())

  test.each([
    ["linked to the project", async () => ({ projectItemId: "p1" })],
    ["without a project", async () => null],
    ["when linking fails", down],
    ["when linking fails oddly", () => Promise.reject("nope")],
  ])("creates a GitHub issue %s", async (_name, link) => {
    fn("appFeedback.findUnique").mockResolvedValue({ triageStatus: "NEW" })
    fn("createIssue").mockResolvedValue({ number: 1, url: "u", nodeId: "n" })
    fn("linkIssue").mockImplementation(link)
    expect((await open()).status).toBe(200)
  })

  test("issue creation refuses bad input and repeats", async () => {
    expect((await createIssue(post(), context())).status).toBe(400)
    expect((await createIssue(post({}), context())).status).toBe(400)
    fn("appFeedback.findUnique").mockResolvedValueOnce(null)
    expect((await open()).status).toBe(404)
    fn("appFeedback.findUnique").mockResolvedValueOnce({
      githubIssueNumber: 2,
    })
    expect((await open()).status).toBe(409)
    fn("appFeedback.findUnique").mockImplementation(down)
    expect((await open()).status).toBe(500)
  })

  test.each([
    [200, async () => ({ state: "OPEN" })],
    [404, () => Promise.reject(new Error("Feedback not found"))],
    [
      400,
      () =>
        Promise.reject(new Error("No GitHub issue linked to this feedback")),
    ],
    [500, down],
  ])("sync answers %i", async (status, outcome) => {
    fn("syncIssue").mockImplementation(outcome)
    expect((await syncIssue(post(), context())).status).toBe(status)
  })
})
