// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { auth, getSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getConcertsPaginated } from "@/lib/concerts/pagination"
import type { TransformedConcert } from "@/lib/concerts/types"
import { GET } from "./route"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: vi.fn() } },
  getSession: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: vi.fn() } },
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
const paginated = vi.mocked(getConcertsPaginated)
const authGetSession = auth.api.getSession as unknown as ReturnType<
  typeof vi.fn
>
const helperGetSession = vi.mocked(getSession)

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
    authGetSession.mockResolvedValue(sessionFor(ALICE.id))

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
    authGetSession.mockResolvedValue(sessionFor(BOB.id))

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
    await get(`limit=${raw}`)

    expect(paginated.mock.calls[0][1]).toBe(expected)
  })

  it("defaults limit to 20 when absent", async () => {
    await get("bandSlug=x")

    expect(paginated.mock.calls[0][1]).toBe(20)
  })
})
