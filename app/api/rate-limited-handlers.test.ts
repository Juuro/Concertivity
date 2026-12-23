// @vitest-environment node
// Behaviour of the handlers behind the rate limit: what happens once a
// request is let through.
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import * as enrich from "./bands/[slug]/enrich/route"
import * as bandBySlug from "./bands/[slug]/route"
import * as orphans from "./bands/orphans/route"
import * as bandValidate from "./bands/validate/route"
import * as concertById from "./concerts/[id]/route"
import * as festivalValidate from "./festivals/validate/route"
import * as profile from "./user/profile/route"

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  db: {
    band: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    user: { findFirst: vi.fn(), update: vi.fn() },
  },
  updateBand: vi.fn(),
  getConcertById: vi.fn(),
  updateConcert: vi.fn(),
  deleteConcert: vi.fn(),
  getOrCreateFestival: vi.fn(),
  revalidate: vi.fn(),
  getArtistInfo: vi.fn(),
  getArtistImageUrl: vi.fn(),
  getArtistWebsiteUrl: vi.fn(),
  searchArtist: vi.fn(),
  searchEvent: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: mocks.session } },
  getSession: mocks.session,
}))
vi.mock("@/lib/prisma", () => ({ prisma: mocks.db }))
vi.mock("@/lib/bands", () => ({ updateBand: mocks.updateBand }))
vi.mock("@/lib/concerts/read", () => ({
  getConcertById: mocks.getConcertById,
}))
vi.mock("@/lib/concerts/mutations/update", () => ({
  updateConcert: mocks.updateConcert,
}))
vi.mock("@/lib/concerts/mutations/delete", () => ({
  deleteConcert: mocks.deleteConcert,
}))
vi.mock("@/lib/concerts/revalidate", () => ({
  revalidateConcertCaches: mocks.revalidate,
}))
vi.mock("@/lib/festivals", () => ({
  getOrCreateFestival: mocks.getOrCreateFestival,
}))
vi.mock("@/utils/lastfm", () => ({ getArtistInfo: mocks.getArtistInfo }))
vi.mock("@/utils/musicbrainz", () => ({
  getArtistImageUrl: mocks.getArtistImageUrl,
  getArtistWebsiteUrl: mocks.getArtistWebsiteUrl,
  searchMusicBrainzArtist: mocks.searchArtist,
  searchMusicBrainzEvent: mocks.searchEvent,
}))

const admin = { user: { id: "u1", role: "admin" } }
const request = (path: string, method = "GET", body?: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
const slugParams = { params: Promise.resolve({ slug: "tool" }) }
const idParams = { params: Promise.resolve({ id: "c1" }) }

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.session.mockResolvedValue(admin)
})

describe("GET /api/bands/[slug]/enrich", () => {
  const call = () => enrich.GET(request("/api/bands/tool/enrich"), slugParams)
  const band = { id: "b1", name: "Tool", websiteUrl: null, imageUrl: null }

  test("rejects a signed-out caller", async () => {
    mocks.session.mockResolvedValue(null)
    expect((await call()).status).toBe(401)
  })

  test("answers 404 for an unknown band", async () => {
    mocks.db.band.findUnique.mockResolvedValue(null)
    expect((await call()).status).toBe(404)
  })

  test("records the attempt when there is nothing to add", async () => {
    mocks.db.band.findUnique.mockResolvedValue(band)
    const res = await call()
    expect((await res.json()).message).toBe("No enrichment data available")
    expect(mocks.db.band.update).toHaveBeenCalledOnce()
  })

  test("stores what was found", async () => {
    mocks.db.band.findUnique.mockResolvedValue(band)
    mocks.getArtistInfo.mockResolvedValue({ url: "u", genres: ["rock"] })
    mocks.getArtistWebsiteUrl.mockResolvedValue("https://tool.example")
    mocks.db.band.update.mockResolvedValue({ id: "b1", slug: "tool" })
    const res = await call()
    expect((await res.json()).url).toBe("/band/tool/")
    expect(mocks.db.band.update.mock.calls[0][0].data.websiteUrl).toBe(
      "https://tool.example/"
    )
  })

  test("answers 500 when the lookup fails", async () => {
    mocks.db.band.findUnique.mockRejectedValue(new Error("down"))
    expect((await call()).status).toBe(500)
  })
})

describe("PUT /api/bands/[slug]", () => {
  const call = (body: unknown) =>
    bandBySlug.PUT(request("/api/bands/tool", "PUT", body), slugParams)

  test("is for admins only", async () => {
    mocks.session.mockResolvedValue(null)
    expect((await call({})).status).toBe(401)
    mocks.session.mockResolvedValue({ user: { id: "u2", role: "user" } })
    expect((await call({})).status).toBe(403)
  })

  test("rejects unsafe URLs", async () => {
    expect((await call({ websiteUrl: "javascript:alert(1)" })).status).toBe(400)
    expect((await call({ imageUrl: "data:text/html,x" })).status).toBe(400)
    expect(mocks.updateBand).not.toHaveBeenCalled()
  })

  test("normalises and clears URLs", async () => {
    mocks.updateBand.mockResolvedValue({ id: "b1" })
    const res = await call({
      name: "Tool",
      websiteUrl: "https://tool.example",
      imageUrl: "",
    })
    expect(res.status).toBe(200)
    expect(mocks.updateBand).toHaveBeenCalledWith("tool", {
      name: "Tool",
      websiteUrl: "https://tool.example/",
      imageUrl: null,
      updatedById: "u1",
    })
    await call({ websiteUrl: null, imageUrl: "https://img.example/a.png" })
    expect(mocks.updateBand).toHaveBeenLastCalledWith("tool", {
      websiteUrl: null,
      imageUrl: "https://img.example/a.png",
      updatedById: "u1",
    })
  })

  test("maps missing, duplicate and failing updates", async () => {
    mocks.updateBand.mockResolvedValue(null)
    expect((await call({})).status).toBe(404)
    mocks.updateBand.mockRejectedValue({ code: "P2002" })
    expect((await call({})).status).toBe(409)
    mocks.updateBand.mockRejectedValue(new Error("down"))
    expect((await call({})).status).toBe(500)
  })
})

describe("/api/bands/orphans", () => {
  const list = () => orphans.GET(request("/api/bands/orphans?limit=500"))
  const remove = (query = "") =>
    orphans.DELETE(request(`/api/bands/orphans${query}`, "DELETE"))
  const rows = [
    { id: "b1", name: "A", slug: "a", createdBy: { name: "N" } },
    { id: "b2", name: "B", slug: "b", createdBy: { email: "e@x.test" } },
    { id: "b3", name: "C", slug: "c", createdBy: null },
  ]

  test("is for admins only", async () => {
    mocks.session.mockResolvedValue(null)
    expect((await list()).status).toBe(401)
    expect((await remove()).status).toBe(401)
    mocks.session.mockResolvedValue({ user: { id: "u2", role: "user" } })
    expect((await list()).status).toBe(403)
    expect((await remove()).status).toBe(403)
  })

  test("lists bands without concerts, capped at 100", async () => {
    mocks.db.band.findMany.mockResolvedValue(rows)
    mocks.db.band.count.mockResolvedValue(3)
    const body = await (await list()).json()
    expect(body.limit).toBe(100)
    expect(body.bands.map((b: { createdBy: string }) => b.createdBy)).toEqual([
      "N",
      "e@x.test",
      null,
    ])
  })

  test("only reports on a dry run", async () => {
    mocks.db.band.findMany.mockResolvedValue(rows)
    const body = await (await remove("?dryRun=true")).json()
    expect(body.count).toBe(3)
    expect(mocks.db.band.deleteMany).not.toHaveBeenCalled()
  })

  test("deletes the orphaned bands", async () => {
    mocks.db.band.findMany.mockResolvedValue(rows)
    mocks.db.band.deleteMany.mockResolvedValue({ count: 3 })
    expect((await (await remove()).json()).deleted).toBe(3)
  })

  test("answers 500 when the database fails", async () => {
    mocks.db.band.findMany.mockRejectedValue(new Error("down"))
    expect((await list()).status).toBe(500)
    expect((await remove()).status).toBe(500)
  })
})

describe.each([
  ["bands", bandValidate.GET, mocks.searchArtist],
  ["festivals", festivalValidate.GET, mocks.searchEvent],
])("GET /api/%s/validate", (kind, GET, search) => {
  const call = (name: string) =>
    GET(request(`/api/${kind}/validate?name=${name}`))

  test("needs a session and a name", async () => {
    expect((await call("a")).status).toBe(400)
    mocks.session.mockResolvedValue(null)
    expect((await call("Tool")).status).toBe(401)
  })

  test("suggests a correction only for a different name", async () => {
    search.mockResolvedValue({ name: "Tool" })
    expect((await (await call("tool")).json()).correctedName).toBeUndefined()
    expect((await (await call("Tol")).json()).correctedName).toBe("Tool")
  })

  test("does not block on a miss or a failure", async () => {
    search.mockResolvedValue(null)
    expect(await (await call("Tool")).json()).toEqual({ found: false })
    search.mockRejectedValue(new Error("down"))
    expect(await (await call("Tool")).json()).toEqual({ found: false })
  })
})

describe("GET /api/bands/validate fallback", () => {
  test("uses Last.fm when MusicBrainz has nothing", async () => {
    mocks.getArtistInfo.mockResolvedValue({ name: "Tool" })
    const call = async (name: string) =>
      (
        await bandValidate.GET(request(`/api/bands/validate?name=${name}`))
      ).json()
    expect((await call("tool")).source).toBe("lastfm")
    expect((await call("Tol")).correctedName).toBe("Tool")
  })
})

describe("/api/concerts/[id]", () => {
  const get = () => concertById.GET(request("/api/concerts/c1"), idParams)
  const put = (body: unknown) =>
    concertById.PUT(request("/api/concerts/c1", "PUT", body), idParams)
  const remove = () =>
    concertById.DELETE(request("/api/concerts/c1", "DELETE"), idParams)

  test("does not look a concert up without a session", async () => {
    mocks.session.mockResolvedValue(null)
    const res = await get()
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: "Unauthorized" })
    expect(mocks.getConcertById).not.toHaveBeenCalled()
  })

  test("returns the caller's concert", async () => {
    const concert = { id: "c1", attendance: { userId: "u1" } }
    mocks.getConcertById.mockResolvedValue(concert)
    const res = await get()
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(concert)
    expect(mocks.getConcertById).toHaveBeenCalledWith("c1", "u1")
  })

  test("answers 404 when the caller has no such concert", async () => {
    mocks.getConcertById.mockResolvedValue(null)
    const res = await get()
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: "Concert not found" })
  })

  test("does not look up an invalid id", async () => {
    for (const id of ["", "a".repeat(65)]) {
      const res = await concertById.GET(request("/api/concerts/x"), {
        params: Promise.resolve({ id }),
      })
      expect(res.status).toBe(404)
      expect(await res.json()).toEqual({ error: "Concert not found" })
    }
    expect(mocks.getConcertById).not.toHaveBeenCalled()
  })

  test("needs a session to change one", async () => {
    mocks.session.mockResolvedValue(null)
    expect((await put({})).status).toBe(401)
    expect((await remove()).status).toBe(401)
  })

  test("creates a named festival and revalidates", async () => {
    mocks.getOrCreateFestival.mockResolvedValue({ id: "f1" })
    mocks.updateConcert.mockResolvedValue({ id: "c1" })
    const res = await put({
      date: "2026-01-01",
      isFestival: true,
      festivalName: "Wacken",
      cost: "12.5",
    })
    expect(res.status).toBe(200)
    expect(mocks.updateConcert.mock.calls[0][2]).toMatchObject({
      festivalId: "f1",
      cost: 12.5,
    })
    expect(mocks.revalidate).toHaveBeenCalledWith("u1")
  })

  test("clears the festival and an empty cost", async () => {
    mocks.updateConcert.mockResolvedValue({ id: "c1" })
    await put({ isFestival: false, cost: "" })
    expect(mocks.updateConcert.mock.calls[0][2]).toMatchObject({
      festivalId: null,
      cost: null,
    })
  })

  test("maps a foreign concert and a failure", async () => {
    mocks.updateConcert.mockResolvedValue(null)
    expect((await put({})).status).toBe(404)
    mocks.updateConcert.mockRejectedValue(new Error("down"))
    expect((await put({})).status).toBe(500)
  })

  test("removes only the caller's attendance", async () => {
    mocks.deleteConcert.mockResolvedValue({ removedAttendance: false })
    expect((await remove()).status).toBe(404)
    mocks.deleteConcert.mockResolvedValue({ removedAttendance: true })
    expect((await remove()).status).toBe(200)
    expect(mocks.deleteConcert).toHaveBeenCalledWith("c1", "u1")
  })
})

describe("PUT /api/user/profile", () => {
  const put = (body: unknown) =>
    profile.PUT(request("/api/user/profile", "PUT", body))

  test("needs a session", async () => {
    mocks.session.mockResolvedValue(null)
    expect((await put({})).status).toBe(401)
  })

  test("validates currency and username", async () => {
    expect((await put({ currency: "XXX" })).status).toBe(400)
    expect((await put({ username: "No Spaces" })).status).toBe(400)
    mocks.db.user.findFirst.mockResolvedValue({ id: "u2" })
    expect((await put({ username: "taken" })).status).toBe(409)
    expect(mocks.db.user.update).not.toHaveBeenCalled()
  })

  test("updates the caller only, private by default", async () => {
    mocks.db.user.update.mockResolvedValue({ id: "u1" })
    const res = await put({
      username: "me",
      currency: "SEK",
      includeUserIdInErrorReports: false,
    })
    expect(res.status).toBe(200)
    expect(mocks.db.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: {
        username: "me",
        isPublic: false,
        hideLocationPublic: true,
        hideCostPublic: true,
        includeUserIdInErrorReports: false,
        currency: "SEK",
      },
    })
  })

  test("maps a duplicate and a failure", async () => {
    mocks.db.user.update.mockRejectedValue({ code: "P2002" })
    expect((await put({})).status).toBe(409)
    mocks.db.user.update.mockRejectedValue(new Error("down"))
    expect((await put({})).status).toBe(500)
  })
})
