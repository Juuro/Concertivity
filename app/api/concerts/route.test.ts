// @vitest-environment node
import * as Sentry from "@sentry/nextjs"
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { auth, getSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getConcertsPaginated } from "@/lib/concerts/pagination"
import type { TransformedConcert } from "@/lib/concerts/types"
import { createConcert } from "@/lib/concerts/mutations/create"
import { revalidateConcertCaches } from "@/lib/concerts/revalidate"
import { ConcertAlreadyExistsError } from "@/lib/concerts/errors"
import { getOrCreateFestival } from "@/lib/festivals"
import { GET, POST } from "./route"

vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => null),
}))
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn() } },
  getSession: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    band: { findMany: vi.fn() },
    festival: { findUnique: vi.fn() },
  },
}))
vi.mock("@/lib/concerts/pagination", () => ({
  getConcertsPaginated: vi.fn(),
}))
vi.mock("@/lib/concerts/mutations/create", () => ({ createConcert: vi.fn() }))
vi.mock("@/lib/concerts/revalidate", () => ({
  revalidateConcertCaches: vi.fn(),
}))
vi.mock("@/lib/festivals", () => ({ getOrCreateFestival: vi.fn() }))

const findUnique = vi.mocked(prisma.user.findUnique) as unknown as ReturnType<
  typeof vi.fn
>
const findManyBands = vi.mocked(prisma.band.findMany) as unknown as ReturnType<
  typeof vi.fn
>
const findUniqueFestival = vi.mocked(
  prisma.festival.findUnique
) as unknown as ReturnType<typeof vi.fn>
const paginated = vi.mocked(getConcertsPaginated)
const authGetSession = auth.api.getSession as unknown as ReturnType<
  typeof vi.fn
>
const helperGetSession = vi.mocked(getSession)
const create = vi.mocked(createConcert)
const revalidate = vi.mocked(revalidateConcertCaches)
const festival = vi.mocked(getOrCreateFestival)

const ALICE = {
  id: "alice-id",
  isPublic: true,
  hideLocationPublic: true,
  hideCostPublic: true,
}
const BOB = {
  id: "bob-id",
  isPublic: false,
  hideLocationPublic: false,
  hideCostPublic: false,
}

function concert(userId: string): TransformedConcert {
  return {
    id: "c1",
    date: "2999-01-01T20:00:00.000Z",
    city: { lat: 52.52, lon: 13.405 },
    venue: "Columbiahalle",
    bands: [],
    isFestival: false,
    festival: null,
    fields: { geocoderAddressFields: { _normalized_city: "Berlin" } },
    attendance: { id: "uc1", userId, cost: "49.50", notes: "Great show" },
    userId,
    cost: "49.50",
  }
}

function page(userId: string) {
  return {
    items: [concert(userId)],
    nextCursor: null,
    prevCursor: null,
    hasMore: false,
    hasPrevious: false,
  }
}

function sessionFor(userId: string) {
  return { user: { id: userId } } as Awaited<ReturnType<typeof getSession>>
}

function get(query: string) {
  return GET(new NextRequest(`http://localhost/api/concerts?${query}`))
}

beforeEach(() => {
  vi.clearAllMocks()
  helperGetSession.mockResolvedValue(null)
  authGetSession.mockResolvedValue(null)
  paginated.mockImplementation(async (_c, _l, _d, filters) =>
    page(filters?.userId ?? "none")
  )
})

describe("GET /api/concerts: hidden location", () => {
  it.each([
    ["username", "username=alice"],
    ["userId", `userId=${ALICE.id}`],
  ])("blanks location for a visitor via %s", async (_name, query) => {
    findUnique.mockResolvedValue(ALICE)

    const res = await get(query)
    const body = await res.json()

    expect(res.status).toBe(200)
    expect(body.items[0].venue).toBeNull()
    expect(body.items[0].city).toEqual({ lat: 0, lon: 0 })
    expect(body.items[0].fields.geocoderAddressFields).toEqual({
      _normalized_city: "",
    })
    expect(body.items[0].date).toBe("")
  })

  it.each([
    ["username", "username=alice"],
    ["userId", `userId=${ALICE.id}`],
  ])("returns location when hide location is off via %s", async (_n, query) => {
    findUnique.mockResolvedValue({ ...ALICE, hideLocationPublic: false })

    const body = await (await get(query)).json()

    expect(body.items[0].venue).toBe("Columbiahalle")
    expect(body.items[0].date).toBe("2999-01-01T20:00:00.000Z")
  })

  it("returns the paginated result unchanged except notes when nothing is hidden", async () => {
    findUnique.mockResolvedValue({
      ...ALICE,
      hideLocationPublic: false,
      hideCostPublic: false,
    })

    const body = await (await get("username=alice")).json()
    const expected = page(ALICE.id)
    expected.items[0].attendance!.notes = null

    expect(body).toEqual(expected)
  })
})

describe("GET /api/concerts: hidden cost and notes", () => {
  it.each([
    ["username", "username=alice"],
    ["userId", `userId=${ALICE.id}`],
  ])("returns no cost or notes anywhere via %s", async (_name, query) => {
    findUnique.mockResolvedValue(ALICE)

    const raw = JSON.stringify(await (await get(query)).json())

    expect(raw).not.toContain("49.50")
    expect(raw).not.toContain("Great show")
  })

  it("keeps cost but never notes when hide cost is off", async () => {
    findUnique.mockResolvedValue({ ...ALICE, hideCostPublic: false })

    const body = await (await get(`userId=${ALICE.id}`)).json()

    expect(body.items[0].attendance.cost).toBe("49.50")
    expect(body.items[0].attendance.notes).toBeNull()
  })

  it("queries only public users' concerts for another viewer", async () => {
    findUnique.mockResolvedValue(ALICE)

    await get(`userId=${ALICE.id}`)

    expect(paginated.mock.calls[0][3]).toMatchObject({
      userId: ALICE.id,
      isPublic: true,
    })
  })
})

describe("GET /api/concerts: owner gets full data", () => {
  it("via userOnly", async () => {
    helperGetSession.mockResolvedValue(sessionFor(ALICE.id))

    const body = await (await get("userOnly=true")).json()

    expect(body.items[0].venue).toBe("Columbiahalle")
    expect(body.items[0].attendance).toMatchObject({
      cost: "49.50",
      notes: "Great show",
    })
  })

  it.each([
    ["username", "username=alice"],
    ["userId", `userId=${ALICE.id}`],
  ])("via %s", async (_name, query) => {
    findUnique.mockResolvedValue(ALICE)
    helperGetSession.mockResolvedValue(sessionFor(ALICE.id))

    const body = await (await get(query)).json()

    expect(body.items[0].venue).toBe("Columbiahalle")
    expect(body.items[0].cost).toBe("49.50")
    expect(body.items[0].attendance.notes).toBe("Great show")
    expect(paginated.mock.calls[0][3]?.isPublic).toBeUndefined()
  })

  it("can see their own non-public profile", async () => {
    findUnique.mockResolvedValue(BOB)
    helperGetSession.mockResolvedValue(sessionFor(BOB.id))

    for (const query of ["username=bob", `userId=${BOB.id}`]) {
      const res = await get(query)
      expect(res.status).toBe(200)
      expect((await res.json()).items[0].attendance.notes).toBe("Great show")
    }
  })

  it("treats a failed session lookup as an anonymous viewer", async () => {
    findUnique.mockResolvedValue(ALICE)
    helperGetSession.mockResolvedValue(null)

    const res = await get("username=alice")

    expect(res.status).toBe(200)
    expect(JSON.stringify(await res.json())).not.toContain("Great show")
  })
})

describe("GET /api/concerts: non-public and missing users", () => {
  async function notFoundBody(query: string, viewer?: string) {
    helperGetSession.mockResolvedValue(viewer ? sessionFor(viewer) : null)
    const res = await get(query)
    return { status: res.status, body: await res.json() }
  }

  it("returns the same 404 for non-public and missing users on both paths", async () => {
    findUnique.mockResolvedValueOnce(BOB)
    const privateByName = await notFoundBody("username=bob")
    findUnique.mockResolvedValueOnce(BOB)
    const privateById = await notFoundBody(`userId=${BOB.id}`)
    findUnique.mockResolvedValueOnce(null)
    const missingById = await notFoundBody("userId=does-not-exist")
    findUnique.mockResolvedValueOnce(null)
    const missingByName = await notFoundBody("username=nobody")

    for (const r of [privateByName, privateById, missingById, missingByName]) {
      expect(r.status).toBe(404)
      expect(r.body).toEqual({ error: "User not found or not public" })
    }
    expect(paginated).not.toHaveBeenCalled()
  })

  it.each([
    ["permanent", null],
    ["running", new Date("2999-01-01")],
  ])("hides a public user with a %s ban", async (_label, banExpires) => {
    findUnique.mockResolvedValue({ ...ALICE, banned: true, banExpires })

    const r = await notFoundBody(`userId=${ALICE.id}`)

    expect(r.status).toBe(404)
    expect(paginated).not.toHaveBeenCalled()
  })

  it("shows a public user again once the ban has expired", async () => {
    findUnique.mockResolvedValue({
      ...ALICE,
      banned: true,
      banExpires: new Date("2000-01-01"),
    })
    paginated.mockResolvedValue(page(ALICE.id))

    expect((await get(`userId=${ALICE.id}`)).status).toBe(200)
  })

  it("gives another signed-in user the same 404", async () => {
    findUnique.mockResolvedValue(BOB)

    const r = await notFoundBody(`userId=${BOB.id}`, ALICE.id)

    expect(r.status).toBe(404)
    expect(paginated).not.toHaveBeenCalled()
  })
})

describe("GET /api/concerts: conflicting and invalid params", () => {
  it("uses the username user's id and settings when userId conflicts", async () => {
    findUnique.mockResolvedValue(ALICE)

    const body = await (await get(`username=alice&userId=${BOB.id}`)).json()

    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { username: "alice" } })
    )
    expect(paginated.mock.calls[0][3]?.userId).toBe(ALICE.id)
    expect(body.items[0].venue).toBeNull()
  })

  it("returns only the session user's concerts when userOnly meets another userId", async () => {
    helperGetSession.mockResolvedValue(sessionFor(BOB.id))

    await get(`userOnly=true&userId=${ALICE.id}`)

    expect(paginated.mock.calls[0][3]?.userId).toBe(BOB.id)
    expect(findUnique).not.toHaveBeenCalled()
  })

  it("returns 401 for userOnly without a session", async () => {
    const res = await get("userOnly=true")

    expect(res.status).toBe(401)
    expect(paginated).not.toHaveBeenCalled()
  })

  it.each([
    ["empty username", "username="],
    ["whitespace userId", "userId=%20%20"],
    ["over-long username", `username=${"a".repeat(101)}`],
    ["over-long userId", `userId=${"a".repeat(101)}`],
  ])("returns 400 for %s", async (_name, query) => {
    const res = await get(query)

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "Invalid parameters" })
    expect(paginated).not.toHaveBeenCalled()
  })

  it.each([
    ["100000", 100],
    ["abc", 20],
    ["0", 1],
    ["-5", 1],
    ["35", 35],
  ])("clamps limit=%s to %s", async (raw, expected) => {
    await get(`username=alice&limit=${raw}`)

    expect(paginated.mock.calls[0][1]).toBe(expected)
  })

  it("defaults limit to 20 when absent", async () => {
    await get("username=alice")

    expect(paginated.mock.calls[0][1]).toBe(20)
  })
})

describe("GET /api/concerts: shared filters", () => {
  it("passes bandSlug, year and city filters through when location is visible", async () => {
    findUnique.mockResolvedValue({ ...ALICE, hideLocationPublic: false })

    await get("username=alice&bandSlug=metallica&year=2024&city=Berlin")

    expect(paginated.mock.calls[0][3]).toEqual({
      userId: ALICE.id,
      isPublic: true,
      bandSlug: "metallica",
      year: 2024,
      city: "Berlin",
    })
  })

  it("ignores city and year filters for another viewer when location is hidden", async () => {
    findUnique.mockResolvedValue(ALICE)

    await get("username=alice&bandSlug=metallica&year=2027&city=Berlin")

    expect(paginated.mock.calls[0][3]).toEqual({
      userId: ALICE.id,
      isPublic: true,
      bandSlug: "metallica",
    })
  })

  it("keeps city and year filters for the owner even when location is hidden", async () => {
    findUnique.mockResolvedValue(ALICE)
    helperGetSession.mockResolvedValue(sessionFor(ALICE.id))

    await get("username=alice&year=2027&city=Berlin")

    expect(paginated.mock.calls[0][3]).toEqual({
      userId: ALICE.id,
      year: 2027,
      city: "Berlin",
    })
  })

  it.each([
    ["no params", ""],
    ["filters only", "bandSlug=metallica&year=2024&city=Berlin"],
  ])(
    "rejects an unscoped listing (%s) without touching data",
    async (_n, q) => {
      const res = await get(q)

      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: "A target user is required" })
      expect(paginated).not.toHaveBeenCalled()
      expect(findUnique).not.toHaveBeenCalled()
    }
  )
})

describe("POST /api/concerts", () => {
  const validBody = {
    date: "2026-06-01",
    venue: "Columbiahalle",
    latitude: 52.5,
    longitude: 13.4,
    bandIds: [{ bandId: "b1", isHeadliner: true }],
  }

  function post(body: unknown) {
    return POST(
      new NextRequest("http://localhost/api/concerts", {
        method: "POST",
        body: JSON.stringify(body),
      })
    )
  }

  beforeEach(() => {
    authGetSession.mockResolvedValue(sessionFor("alice-id"))
    create.mockResolvedValue({ id: "new-concert" } as never)
    findManyBands.mockImplementation(
      async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => ({ id }))
    )
    findUniqueFestival.mockImplementation(
      async ({ where }: { where: { id: string } }) => ({ id: where.id })
    )
  })

  it("returns 401 without a session", async () => {
    authGetSession.mockResolvedValue(null)

    const res = await post(validBody)

    expect(res.status).toBe(401)
    expect(create).not.toHaveBeenCalled()
  })

  it.each(["date", "venue", "latitude", "longitude"])(
    "returns 400 when %s is missing",
    async (field) => {
      const res = await post({ ...validBody, [field]: undefined })

      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: expect.any(String) })
      expect(create).not.toHaveBeenCalled()
      expect(revalidate).not.toHaveBeenCalled()
    }
  )

  it("accepts 0 coordinates and 0 cost", async () => {
    const res = await post({
      ...validBody,
      latitude: 0,
      longitude: 0,
      cost: 0,
    })

    expect(res.status).toBe(201)
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        latitude: 0,
        longitude: 0,
        cost: 0,
      })
    )
  })

  it.each([
    ["invalid date", { date: "2026-02-31" }],
    ["out-of-range latitude", { latitude: 91 }],
    ["out-of-range longitude", { longitude: -181 }],
    ["blank venue", { venue: "   " }],
    ["overlong venue", { venue: "v".repeat(201) }],
    ["negative cost", { cost: -1 }],
    ["NaN cost string", { cost: "NaN" }],
    ["cost exceeding Decimal(10,2)", { cost: 100_000_000 }],
    ["invalid isFestival", { isFestival: "yes" }],
    ["blank festivalName", { isFestival: true, festivalName: "   " }],
    ["empty bandId", { bandIds: [{ bandId: "" }] }],
    ["duplicate bandId", { bandIds: [{ bandId: "b1" }, { bandId: "b1" }] }],
  ])("returns 400 for %s without writing anything", async (_label, patch) => {
    const res = await post({ ...validBody, ...patch })

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: expect.any(String) })
    expect(festival).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("returns 400 when a bandId does not exist and does not create a festival", async () => {
    findManyBands.mockResolvedValue([])

    const res = await post({
      ...validBody,
      isFestival: true,
      festivalName: "Rock am Ring",
      bandIds: [{ bandId: "missing-band", isHeadliner: true }],
    })

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: expect.stringContaining("bandIds"),
    })
    expect(festival).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("returns 400 when festivalId does not exist", async () => {
    findUniqueFestival.mockResolvedValue(null)

    const res = await post({
      ...validBody,
      isFestival: true,
      festivalId: "missing-fest",
    })

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: expect.stringContaining("festivalId"),
    })
    expect(create).not.toHaveBeenCalled()
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("returns 400 for malformed JSON body", async () => {
    const res = await POST(
      new NextRequest("http://localhost/api/concerts", {
        method: "POST",
        body: "{not-json",
      })
    )

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "body: not valid JSON" })
    expect(create).not.toHaveBeenCalled()
  })

  it("creates the concert for the session user and revalidates caches", async () => {
    const res = await post({ ...validBody, cost: "49.5" })

    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: "new-concert" })
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "alice-id",
        venue: "Columbiahalle",
        cost: 49.5,
        isFestival: false,
        bandIds: validBody.bandIds,
      })
    )
    expect(revalidate).toHaveBeenCalledWith("alice-id")
  })

  it.each([undefined, null, ""])("treats cost=%j as no cost", async (cost) => {
    await post({ ...validBody, cost })

    expect(create.mock.calls[0][0].cost).toBeUndefined()
  })

  it("creates a festival from its name when no festivalId is given", async () => {
    festival.mockResolvedValue({ id: "fest-1" } as never)

    await post({ ...validBody, isFestival: true, festivalName: "Rock am Ring" })

    expect(festival).toHaveBeenCalledWith("Rock am Ring", undefined, "alice-id")
    expect(create.mock.calls[0][0]).toMatchObject({
      isFestival: true,
      festivalId: "fest-1",
    })
  })

  it("uses a provided festivalId without creating a festival", async () => {
    await post({
      ...validBody,
      isFestival: true,
      festivalName: "Rock am Ring",
      festivalId: "fest-9",
    })

    expect(festival).not.toHaveBeenCalled()
    expect(create.mock.calls[0][0].festivalId).toBe("fest-9")
  })

  it("returns 409 with the edit path when the concert already exists", async () => {
    create.mockRejectedValue(new ConcertAlreadyExistsError("existing-1"))

    const res = await post(validBody)

    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({
      concertId: "existing-1",
      editPath: "/concerts/edit/existing-1",
    })
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("returns 500 and reports unexpected errors", async () => {
    const boom = new Error("db down")
    create.mockRejectedValue(boom)
    vi.spyOn(console, "error").mockImplementation(() => {})

    const res = await post(validBody)

    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: "Failed to create concert" })
    expect(Sentry.captureException).toHaveBeenCalledWith(boom)
  })
})

describe("GET /api/concerts query values", () => {
  const get = (query: string) =>
    GET(new NextRequest(`http://localhost/api/concerts?userOnly=true&${query}`))

  beforeEach(() => {
    helperGetSession.mockResolvedValue({ user: { id: "u1" } } as never)
    paginated.mockReset()
    paginated.mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
    } as never)
  })

  it.each([
    "direction=sideways",
    "year=20",
    "year=abcd",
    "cursor=",
    `cursor=${"a".repeat(65)}`,
    `bandSlug=${"a".repeat(401)}`,
    `city=${"a".repeat(201)}`,
    "city=a%00",
    "username=a%00",
    "userId=a%00",
  ])("refuses %s", async (query) => {
    expect((await get(query)).status).toBe(400)
    expect(paginated).not.toHaveBeenCalled()
  })

  it("treats empty filters as absent", async () => {
    expect((await get("direction=&year=&bandSlug=&city=")).status).toBe(200)
    expect(paginated).toHaveBeenCalledWith(undefined, 20, "forward", {
      userId: "u1",
    })
  })

  it.each(["forward", "backward"])(
    "accepts the %s scroll request",
    async (direction) => {
      const res = await get(
        `cursor=clx1&limit=20&direction=${direction}&year=2024&city=Berlin&bandSlug=tool`
      )
      expect(res.status).toBe(200)
      expect(paginated).toHaveBeenCalledWith("clx1", 20, direction, {
        userId: "u1",
        year: 2024,
        city: "Berlin",
        bandSlug: "tool",
      })
    }
  )
})
