// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { revalidateConcertCaches } from "@/lib/concerts/revalidate"
import { getOrCreateFestival } from "@/lib/festivals"
import { deleteConcert } from "@/lib/concerts/mutations/delete"
import { DELETE, PUT } from "./route"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({
  enforceRateLimit: vi.fn(async () => null),
}))
vi.mock("@/lib/auth", () => ({
  auth: { api: {} },
  getSession: vi.fn(),
}))
vi.mock("@/lib/ban", async (original) => ({
  ...(await original<typeof import("@/lib/ban")>()),
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/concerts/revalidate", () => ({
  revalidateConcertCaches: vi.fn(),
}))
vi.mock("@/lib/festivals", () => ({ getOrCreateFestival: vi.fn() }))
vi.mock("@/lib/concerts/mutations/delete", () => ({ deleteConcert: vi.fn() }))

const session = vi.mocked(getSession)
const revalidate = vi.mocked(revalidateConcertCaches)
const festival = vi.mocked(getOrCreateFestival)
const removeConcert = vi.mocked(deleteConcert)

function putRequest(id: string, body: unknown) {
  return PUT(
    new NextRequest(`http://localhost/api/concerts/${id}`, {
      method: "PUT",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  )
}

function deleteRequest(id: string) {
  return DELETE(
    new NextRequest(`http://localhost/api/concerts/${id}`, {
      method: "DELETE",
    }),
    { params: Promise.resolve({ id }) }
  )
}

interface FakeConcertState {
  venue: string
  date: Date
  latitude: number
  longitude: number
  isFestival: boolean
  festivalId: string | null
  cost: number | null
  supportingActIds: Array<{ bandId: string; sortOrder: number }>
  headliners: Array<{
    concertId: string
    bandId: string
    isHeadliner: boolean
    sortOrder: number
  }>
}

function setupInMemorySingleAttendeeConcert(
  concertId: string,
  userId: string,
  knownBandIds: string[],
  knownFestivalIds: string[] = []
) {
  const bandsById = new Map(
    knownBandIds.map((id) => [
      id,
      {
        id,
        name: `Band ${id}`,
        slug: id,
        imageUrl: null,
        imageEnrichedAt: null,
        lastfmUrl: null,
        websiteUrl: null,
        genres: [],
        bio: null,
        createdById: userId,
        updatedById: null,
      },
    ])
  )
  const festivalSet = new Set(knownFestivalIds)

  const state: FakeConcertState = {
    venue: "Original Venue",
    date: new Date("2026-06-01T00:00:00.000Z"),
    latitude: 52.52,
    longitude: 13.405,
    isFestival: false,
    festivalId: null,
    cost: 40,
    supportingActIds: [],
    headliners: [
      {
        concertId,
        bandId: knownBandIds[0],
        isHeadliner: true,
        sortOrder: 0,
      },
    ],
  }

  let failOnConcertBandCreate = false
  let failOnConcertUpdate = false

  const buildConcertRecord = (target: FakeConcertState) => ({
    id: concertId,
    date: target.date,
    latitude: target.latitude,
    longitude: target.longitude,
    venue: target.venue,
    normalizedCity: "Berlin",
    isFestival: target.isFestival,
    festivalId: target.festivalId,
    festival: null,
    bands: target.headliners.map((h) => ({
      ...h,
      band: bandsById.get(h.bandId)!,
    })),
    attendees: [
      {
        id: "att-1",
        userId,
        concertId,
        cost: target.cost,
        notes: null,
        supportingActIds: target.supportingActIds,
      },
    ],
    _count: { attendees: 1 },
  })

  const makeAdapter = (target: FakeConcertState) => ({
    userConcert: {
      findUnique: vi.fn(async () => ({
        id: "att-1",
        userId,
        concertId,
        cost: target.cost,
        notes: null,
        supportingActIds: target.supportingActIds,
      })),
      update: vi.fn(async ({ data }: any) => {
        if (data.cost !== undefined) target.cost = data.cost
        if (data.supportingActIds !== undefined) {
          target.supportingActIds = data.supportingActIds
        }
        return {}
      }),
    },
    concertBand: {
      deleteMany: vi.fn(async () => {
        target.headliners = []
        return { count: 1 }
      }),
      createMany: vi.fn(async ({ data }: any) => {
        if (failOnConcertBandCreate) {
          throw new Error("simulated concertBand write failure")
        }
        for (const row of data) {
          if (!bandsById.has(row.bandId)) {
            throw new Error("Foreign key constraint violated")
          }
        }
        target.headliners = data
        return { count: data.length }
      }),
    },
    concert: {
      findUnique: vi.fn(async () => buildConcertRecord(target)),
      findMany: vi.fn(async () => []),
      update: vi.fn(async ({ data }: any) => {
        if (failOnConcertUpdate) {
          throw new Error("simulated concert update failure")
        }
        if (data.date !== undefined) target.date = data.date
        if (data.latitude !== undefined) target.latitude = data.latitude
        if (data.longitude !== undefined) target.longitude = data.longitude
        if (data.venue !== undefined) target.venue = data.venue
        if (data.isFestival !== undefined) target.isFestival = data.isFestival
        if (data.festivalId !== undefined) target.festivalId = data.festivalId
        return buildConcertRecord(target)
      }),
    },
  })

  const live = makeAdapter(state)
  vi.mocked(prisma.userConcert.findUnique).mockImplementation(
    live.userConcert.findUnique as any
  )
  vi.mocked(prisma.userConcert.update).mockImplementation(
    live.userConcert.update as any
  )
  vi.mocked(prisma.concertBand.deleteMany).mockImplementation(
    live.concertBand.deleteMany as any
  )
  vi.mocked(prisma.concertBand.createMany).mockImplementation(
    live.concertBand.createMany as any
  )
  vi.mocked(prisma.concert.findUnique).mockImplementation(
    live.concert.findUnique as any
  )
  vi.mocked(prisma.concert.findMany).mockImplementation(
    live.concert.findMany as any
  )
  vi.mocked(prisma.concert.update).mockImplementation(
    live.concert.update as any
  )
  vi.mocked(prisma.band.findMany).mockImplementation((async ({
    where,
  }: any) => {
    const ids: string[] = where?.id?.in ?? []
    return ids.filter((id) => bandsById.has(id)).map((id) => bandsById.get(id)!)
  }) as any)
  vi.mocked(prisma.festival.findUnique).mockImplementation((async ({
    where,
  }: any) => (festivalSet.has(where?.id) ? { id: where.id } : null)) as any)
  vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => {
    const staged = structuredClone(state)
    const tx = makeAdapter(staged)
    const result = await callback(tx as any)
    Object.assign(state, staged)
    return result
  })

  return {
    state,
    setFailOnConcertBandCreate(value: boolean) {
      failOnConcertBandCreate = value
    },
    setFailOnConcertUpdate(value: boolean) {
      failOnConcertUpdate = value
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  session.mockResolvedValue({ user: { id: "u1" } } as never)
})

describe("PUT & DELETE /api/concerts/[id] path id validation", () => {
  it.each(["", "a".repeat(65), "bad\u0000id"])(
    "returns 404 for invalid id %j without touching the database",
    async (id) => {
      const putRes = await putRequest(id, { venue: "Club" })
      expect(putRes.status).toBe(404)
      expect(await putRes.json()).toEqual({
        error: "Concert not found or not authorized",
      })

      const delRes = await deleteRequest(id)
      expect(delRes.status).toBe(404)
      expect(await delRes.json()).toEqual({
        error: "Concert not found or not authorized",
      })

      expect(prisma.userConcert.findUnique).not.toHaveBeenCalled()
      expect(removeConcert).not.toHaveBeenCalled()
      expect(revalidate).not.toHaveBeenCalled()
    }
  )
})

describe("PUT /api/concerts/[id] input validation and atomicity", () => {
  it("answers 400 for an unknown bandId and keeps the concert's headliners", async () => {
    const { state } = setupInMemorySingleAttendeeConcert("c1", "u1", ["b1"])

    const res = await putRequest("c1", {
      venue: "New Venue",
      bandIds: [{ bandId: "non-existent-band", isHeadliner: true }],
    })

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: expect.stringContaining("bandIds"),
    })
    expect(state.headliners).toEqual([
      { concertId: "c1", bandId: "b1", isHeadliner: true, sortOrder: 0 },
    ])
    expect(state.venue).toBe("Original Venue")
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("rolls back every write when a database failure happens during a band update", async () => {
    const harness = setupInMemorySingleAttendeeConcert("c1", "u1", ["b1", "b2"])
    harness.setFailOnConcertBandCreate(true)

    const res = await putRequest("c1", {
      venue: "New Venue",
      cost: 80,
      bandIds: [{ bandId: "b2", isHeadliner: true }],
    })

    expect(res.status).toBe(500)
    expect(harness.state.headliners).toEqual([
      { concertId: "c1", bandId: "b1", isHeadliner: true, sortOrder: 0 },
    ])
    expect(harness.state.venue).toBe("Original Venue")
    expect(harness.state.cost).toBe(40)
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("rolls back band replacement when the shared concert update fails", async () => {
    const harness = setupInMemorySingleAttendeeConcert("c1", "u1", ["b1", "b2"])
    harness.setFailOnConcertUpdate(true)

    const res = await putRequest("c1", {
      venue: "New Venue",
      cost: 80,
      bandIds: [{ bandId: "b2", isHeadliner: true }],
    })

    expect(res.status).toBe(500)
    expect(harness.state.headliners).toEqual([
      { concertId: "c1", bandId: "b1", isHeadliner: true, sortOrder: 0 },
    ])
    expect(harness.state.venue).toBe("Original Venue")
    expect(harness.state.cost).toBe(40)
    expect(revalidate).not.toHaveBeenCalled()
  })

  it.each([
    ["invalid date", { date: "2026-02-31" }],
    ["latitude out of range", { latitude: -91 }],
    ["longitude out of range", { longitude: 181 }],
    ["blank venue", { venue: "   " }],
    ["overlong venue", { venue: "v".repeat(201) }],
    ["negative cost", { cost: -5 }],
    ["NaN cost", { cost: "NaN" }],
    ["overflow cost", { cost: 100_000_000 }],
    ["non-boolean isFestival", { isFestival: 1 }],
    ["empty festivalId", { festivalId: "" }],
    ["blank festivalName", { isFestival: true, festivalName: "   " }],
    ["invalid bandIds item", { bandIds: [{ bandId: "" }] }],
  ])("answers 400 for %s without changing anything", async (_label, body) => {
    const { state } = setupInMemorySingleAttendeeConcert("c1", "u1", ["b1"])

    const res = await putRequest("c1", body)

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: expect.any(String) })
    expect(state.venue).toBe("Original Venue")
    expect(state.cost).toBe(40)
    expect(festival).not.toHaveBeenCalled()
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("saves a cost edit when the form sends a headliner again as support act", async () => {
    const { state } = setupInMemorySingleAttendeeConcert("c1", "u1", ["b1"])

    const res = await putRequest("c1", {
      cost: 55,
      bandIds: [
        { bandId: "b1", isHeadliner: true },
        { bandId: "b1", isHeadliner: false },
      ],
    })

    expect(res.status).toBe(200)
    expect(state.cost).toBe(55)
    expect(state.headliners).toEqual([
      { concertId: "c1", bandId: "b1", isHeadliner: true, sortOrder: 0 },
    ])
    expect(state.supportingActIds).toEqual([])
    expect(revalidate).toHaveBeenCalledWith("u1")
  })

  it("answers 400 when festivalId does not exist", async () => {
    setupInMemorySingleAttendeeConcert("c1", "u1", ["b1"], ["f-existing"])

    const res = await putRequest("c1", {
      isFestival: true,
      festivalId: "f-missing",
    })

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({
      error: expect.stringContaining("festivalId"),
    })
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("accepts form-style edits including 0 coordinates, string cost, and revalidates caches", async () => {
    const { state } = setupInMemorySingleAttendeeConcert("c1", "u1", [
      "b1",
      "b2",
      "b3",
    ])

    const res = await putRequest("c1", {
      date: "2026-07-04",
      latitude: 0,
      longitude: 0,
      venue: "  New Arena  ",
      isFestival: false,
      cost: "55.5",
      bandIds: [
        { bandId: "b2", isHeadliner: true },
        { bandId: "b3", isHeadliner: false },
      ],
    })

    expect(res.status).toBe(200)
    expect(state.venue).toBe("New Arena")
    expect(state.latitude).toBe(0)
    expect(state.longitude).toBe(0)
    expect(state.cost).toBe(55.5)
    expect(state.headliners).toEqual([
      { concertId: "c1", bandId: "b2", isHeadliner: true, sortOrder: 0 },
    ])
    expect(state.supportingActIds).toEqual([{ bandId: "b3", sortOrder: 0 }])
    expect(revalidate).toHaveBeenCalledWith("u1")
  })
})
