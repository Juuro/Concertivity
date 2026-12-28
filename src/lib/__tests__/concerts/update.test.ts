import { beforeEach, describe, expect, test, vi } from "vitest"
import { prisma } from "@/lib/prisma"
import { updateConcert } from "@/lib/concerts/mutations/update"

function mkBand(id: string, name: string, slug: string) {
  return {
    id,
    name,
    slug,
    imageUrl: null,
    imageEnrichedAt: null,
    websiteUrl: null,
    genres: [],
    createdById: "u1",
    updatedById: null,
  }
}

describe("update.ts dedicated coverage", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  test("returns null when attendance exists but concert no longer exists", async () => {
    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-1",
      userId: "user-1",
      concertId: "c-1",
      cost: null,
      notes: null,
      supportingActIds: [],
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(null)

    const result = await updateConcert("c-1", "user-1", { venue: "X" })
    expect(result).toBeNull()
  })

  test("fork path merges into matching concert and skips create when already attending match", async () => {
    const userId = "user-1"
    const headliner = mkBand("band-1", "Band 1", "band-1")
    const existing = {
      id: "c-source",
      date: new Date("2024-06-01T00:00:00.000Z"),
      latitude: 52.52,
      longitude: 13.4,
      venue: "Old Venue",
      normalizedCity: "Berlin",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        { bandId: "band-1", isHeadliner: true, sortOrder: 0, band: headliner },
      ],
      _count: { attendees: 2 },
    }

    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-source",
      userId,
      concertId: "c-source",
      cost: 40,
      notes: "note",
      supportingActIds: [{ bandId: "band-s1", sortOrder: 0 }],
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(existing as any)

    const createdFork = {
      id: "c-fork",
      date: new Date("2024-06-02T00:00:00.000Z"),
      latitude: 52.52,
      longitude: 13.4,
      venue: "Old Venue",
      normalizedCity: "Berlin",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        { bandId: "band-1", isHeadliner: true, sortOrder: 0, band: headliner },
      ],
      attendees: [
        {
          id: "att-fork",
          userId,
          concertId: "c-fork",
          cost: 40,
          notes: "note",
          supportingActIds: [{ bandId: "band-s1", sortOrder: 0 }],
        },
      ],
      _count: { attendees: 1 },
    }
    vi.mocked(prisma.concert.create).mockResolvedValueOnce(createdFork as any)
    vi.mocked(prisma.concert.findMany).mockResolvedValueOnce([
      { id: "c-match" },
    ] as any)
    // existing attendance on matching concert => no prisma.userConcert.create
    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-existing-match",
      userId,
      concertId: "c-match",
      cost: 99,
      notes: null,
      supportingActIds: [],
    } as any)

    vi.mocked(prisma.userConcert.delete).mockResolvedValue({} as any)
    vi.mocked(prisma.concert.delete).mockResolvedValue({} as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      id: "c-match",
      date: new Date("2024-06-02T00:00:00.000Z"),
      latitude: 52.52,
      longitude: 13.4,
      venue: "Merged Venue",
      normalizedCity: "Berlin",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        { bandId: "band-1", isHeadliner: true, sortOrder: 0, band: headliner },
      ],
      attendees: [
        {
          id: "att-existing-match",
          userId,
          concertId: "c-match",
          cost: 99,
          notes: null,
          supportingActIds: [],
        },
      ],
      _count: { attendees: 2 },
    } as any)

    const result = await updateConcert("c-source", userId, {
      date: new Date("2024-06-02T00:00:00.000Z"),
      bandIds: [
        { bandId: "band-1", isHeadliner: true },
        { bandId: "band-s1", isHeadliner: false },
      ],
    })

    expect(result?.id).toBe("c-match")
    expect(prisma.userConcert.create).not.toHaveBeenCalled()
  })

  test("multi-attendee hard guard strips bandIds, updates support acts, and still updates attendance cost", async () => {
    const userId = "user-2"
    const band = mkBand("band-1", "Band 1", "band-1")
    const existing = {
      id: "c-hard-guard",
      date: new Date("2024-07-01T00:00:00.000Z"),
      latitude: 50,
      longitude: 8,
      venue: "Venue",
      normalizedCity: "City",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [{ bandId: "band-1", isHeadliner: true, sortOrder: 0, band }],
      _count: { attendees: 3 },
    }

    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-hg",
      userId,
      concertId: "c-hard-guard",
      cost: 10,
      notes: null,
      supportingActIds: [],
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(existing as any)
    vi.mocked(prisma.userConcert.update).mockResolvedValue({} as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      ...existing,
      attendees: [
        {
          id: "att-hg",
          userId,
          concertId: "c-hard-guard",
          cost: 25,
          notes: null,
          supportingActIds: [],
        },
      ],
    } as any)
    vi.mocked(prisma.concert.findMany).mockResolvedValueOnce([] as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      ...existing,
      attendees: [
        {
          id: "att-hg",
          userId,
          concertId: "c-hard-guard",
          cost: 25,
          notes: null,
          supportingActIds: [],
        },
      ],
      _count: { attendees: 3 },
    } as any)

    const result = await updateConcert("c-hard-guard", userId, {
      // keeps forkTrigger false but makes noCoreFieldChanged false
      isFestival: true,
      cost: 25,
      bandIds: [
        { bandId: "band-1", isHeadliner: true },
        { bandId: "band-support", isHeadliner: false },
      ],
    })

    expect(result).not.toBeNull()
    expect(prisma.userConcert.update).toHaveBeenCalledTimes(2)
    expect(prisma.concertBand.deleteMany).not.toHaveBeenCalled()
  })

  test("multi-attendee same co-headliner set only stores non-headliners in supportingActIds", async () => {
    const userId = "user-co"
    const b1 = mkBand("band-1", "One", "one")
    const b2 = mkBand("band-2", "Two", "two")
    const existing = {
      id: "c-co",
      date: new Date("2024-07-01T00:00:00.000Z"),
      latitude: 50,
      longitude: 8,
      venue: "Venue",
      normalizedCity: "City",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        { bandId: "band-1", isHeadliner: true, sortOrder: 0, band: b1 },
        { bandId: "band-2", isHeadliner: true, sortOrder: 1, band: b2 },
      ],
      _count: { attendees: 2 },
    }

    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-co",
      userId,
      concertId: "c-co",
      cost: null,
      notes: null,
      supportingActIds: [],
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(existing as any)
    vi.mocked(prisma.userConcert.update).mockResolvedValue({} as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      ...existing,
      attendees: [
        {
          id: "att-co",
          userId,
          concertId: "c-co",
          cost: null,
          notes: null,
          supportingActIds: [{ bandId: "band-s", sortOrder: 0 }],
        },
      ],
    } as any)
    vi.mocked(prisma.band.findMany).mockResolvedValueOnce([
      mkBand("band-s", "Support", "support"),
    ] as any)

    await updateConcert("c-co", userId, {
      bandIds: [
        { bandId: "band-1", isHeadliner: true },
        { bandId: "band-2", isHeadliner: true },
        { bandId: "band-s", isHeadliner: false },
      ],
    })

    expect(prisma.userConcert.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          supportingActIds: [{ bandId: "band-s", sortOrder: 0 }],
        }),
      })
    )
    expect(prisma.concertBand.deleteMany).not.toHaveBeenCalled()
    expect(prisma.concertBand.createMany).not.toHaveBeenCalled()
  })

  test("single-attendee co-headliner reorder persists ConcertBand sortOrder", async () => {
    const userId = "user-reorder-1"
    const b1 = mkBand("band-1", "One", "one")
    const b2 = mkBand("band-2", "Two", "two")
    const existing = {
      id: "c-reorder-1",
      date: new Date("2024-07-01T00:00:00.000Z"),
      latitude: 50,
      longitude: 8,
      venue: "Venue",
      normalizedCity: "City",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        { bandId: "band-1", isHeadliner: true, sortOrder: 0, band: b1 },
        { bandId: "band-2", isHeadliner: true, sortOrder: 1, band: b2 },
      ],
      _count: { attendees: 1 },
    }

    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      if (typeof callback === "function") {
        return callback(prisma as never)
      }
      return Promise.all(callback)
    })
    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-r1",
      userId,
      concertId: "c-reorder-1",
      cost: null,
      notes: null,
      supportingActIds: [],
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(existing as any)
    vi.mocked(prisma.userConcert.update).mockResolvedValue({} as any)
    vi.mocked(prisma.concertBand.deleteMany).mockResolvedValue({} as any)
    vi.mocked(prisma.concertBand.createMany).mockResolvedValue({
      count: 2,
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      ...existing,
      bands: [
        { bandId: "band-2", isHeadliner: true, sortOrder: 0, band: b2 },
        { bandId: "band-1", isHeadliner: true, sortOrder: 1, band: b1 },
      ],
      attendees: [
        {
          id: "att-r1",
          userId,
          concertId: "c-reorder-1",
          cost: null,
          notes: null,
          supportingActIds: [],
        },
      ],
    } as any)
    vi.mocked(prisma.band.findMany).mockResolvedValueOnce([] as any)

    const result = await updateConcert("c-reorder-1", userId, {
      bandIds: [
        { bandId: "band-2", isHeadliner: true },
        { bandId: "band-1", isHeadliner: true },
      ],
    })

    expect(result?.id).toBe("c-reorder-1")
    expect(prisma.concertBand.deleteMany).toHaveBeenCalledWith({
      where: { concertId: "c-reorder-1" },
    })
    expect(prisma.concertBand.createMany).toHaveBeenCalledWith({
      data: [
        {
          concertId: "c-reorder-1",
          bandId: "band-2",
          isHeadliner: true,
          sortOrder: 0,
        },
        {
          concertId: "c-reorder-1",
          bandId: "band-1",
          isHeadliner: true,
          sortOrder: 1,
        },
      ],
    })
    expect(prisma.$transaction).toHaveBeenCalled()
  })

  test("multi-attendee co-headliner reorder persists shared ConcertBand sortOrder", async () => {
    const userId = "user-reorder-2"
    const b1 = mkBand("band-1", "One", "one")
    const b2 = mkBand("band-2", "Two", "two")
    const existing = {
      id: "c-reorder-2",
      date: new Date("2024-07-01T00:00:00.000Z"),
      latitude: 50,
      longitude: 8,
      venue: "Venue",
      normalizedCity: "City",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        { bandId: "band-1", isHeadliner: true, sortOrder: 0, band: b1 },
        { bandId: "band-2", isHeadliner: true, sortOrder: 1, band: b2 },
      ],
      _count: { attendees: 2 },
    }

    vi.mocked(prisma.$transaction).mockImplementation(async (callback) => {
      if (typeof callback === "function") {
        return callback(prisma as never)
      }
      return Promise.all(callback)
    })
    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-r2",
      userId,
      concertId: "c-reorder-2",
      cost: null,
      notes: null,
      supportingActIds: [],
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(existing as any)
    vi.mocked(prisma.userConcert.update).mockResolvedValue({} as any)
    vi.mocked(prisma.concertBand.deleteMany).mockResolvedValue({} as any)
    vi.mocked(prisma.concertBand.createMany).mockResolvedValue({
      count: 2,
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      ...existing,
      bands: [
        { bandId: "band-2", isHeadliner: true, sortOrder: 0, band: b2 },
        { bandId: "band-1", isHeadliner: true, sortOrder: 1, band: b1 },
      ],
      attendees: [
        {
          id: "att-r2",
          userId,
          concertId: "c-reorder-2",
          cost: null,
          notes: null,
          supportingActIds: [{ bandId: "band-s", sortOrder: 0 }],
        },
      ],
    } as any)
    vi.mocked(prisma.band.findMany).mockResolvedValueOnce([
      mkBand("band-s", "Support", "support"),
    ] as any)

    const result = await updateConcert("c-reorder-2", userId, {
      bandIds: [
        { bandId: "band-2", isHeadliner: true },
        { bandId: "band-1", isHeadliner: true },
        { bandId: "band-s", isHeadliner: false },
      ],
    })

    expect(result?.id).toBe("c-reorder-2")
    expect(prisma.concertBand.deleteMany).toHaveBeenCalledWith({
      where: { concertId: "c-reorder-2" },
    })
    expect(prisma.concertBand.createMany).toHaveBeenCalledWith({
      data: [
        {
          concertId: "c-reorder-2",
          bandId: "band-2",
          isHeadliner: true,
          sortOrder: 0,
        },
        {
          concertId: "c-reorder-2",
          bandId: "band-1",
          isHeadliner: true,
          sortOrder: 1,
        },
      ],
    })
    expect(prisma.$transaction).toHaveBeenCalled()
  })

  test("single-attendee band rewrite and shared geo update execute band and geocoding branches", async () => {
    const userId = "user-3"
    const oldHeadliner = mkBand("band-old", "Old", "old")
    const newHeadliner = mkBand("band-new", "New", "new")
    const existing = {
      id: "c-single",
      date: new Date("2024-08-10T00:00:00.000Z"),
      latitude: 1,
      longitude: 2,
      venue: "Old Venue",
      normalizedCity: "Old City",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        {
          bandId: "band-old",
          isHeadliner: true,
          sortOrder: 0,
          band: oldHeadliner,
        },
      ],
      _count: { attendees: 1 },
    }

    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-single",
      userId,
      concertId: "c-single",
      cost: 30,
      notes: "a",
      supportingActIds: [],
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(existing as any)
    vi.mocked(prisma.userConcert.update).mockResolvedValue({} as any)
    vi.mocked(prisma.concertBand.deleteMany).mockResolvedValue({} as any)
    vi.mocked(prisma.concertBand.createMany).mockResolvedValue({
      count: 1,
    } as any)
    vi.mocked(prisma.concert.update).mockResolvedValue({} as any)

    // post-update check for potential matching concert
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      id: "c-single",
      date: new Date("2024-08-10T00:00:00.000Z"),
      latitude: 3,
      longitude: 4,
      bands: [{ bandId: "band-new", isHeadliner: true }],
    } as any)
    vi.mocked(prisma.concert.findMany).mockResolvedValueOnce([] as any)

    // final fetch
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      ...existing,
      latitude: 3,
      longitude: 4,
      bands: [
        {
          bandId: "band-new",
          isHeadliner: true,
          sortOrder: 0,
          band: newHeadliner,
        },
      ],
      attendees: [
        {
          id: "att-single",
          userId,
          concertId: "c-single",
          cost: 31,
          notes: "b",
          supportingActIds: [{ bandId: "band-support", sortOrder: 0 }],
        },
      ],
    } as any)
    vi.mocked(prisma.band.findMany).mockResolvedValueOnce([
      mkBand("band-support", "Support", "support"),
    ] as any)

    const result = await updateConcert("c-single", userId, {
      latitude: 3,
      longitude: 4,
      cost: 31,
      notes: "b",
      bandIds: [
        { bandId: "band-new", isHeadliner: true },
        { bandId: "band-support", isHeadliner: false },
      ],
    })

    expect(result?.id).toBe("c-single")
    expect(prisma.concertBand.deleteMany).toHaveBeenCalledWith({
      where: { concertId: "c-single" },
    })
    expect(prisma.concertBand.createMany).toHaveBeenCalledWith({
      data: [
        {
          concertId: "c-single",
          bandId: "band-new",
          isHeadliner: true,
          sortOrder: 0,
        },
      ],
    })
    expect(prisma.concert.update).toHaveBeenCalled()
  })

  test("reproduces/prevents headliner loss and rolls back every write when band update fails", async () => {
    const userId = "user-atomic"
    const concertId = "c-atomic"
    const existingBand = mkBand("band-known", "Known", "known")

    const state = {
      venue: "Original Venue",
      cost: 20 as number | null,
      supportingActIds: [
        { bandId: "band-old-support", sortOrder: 0 },
      ] as Array<{
        bandId: string
        sortOrder: number
      }>,
      headliners: [
        { concertId, bandId: "band-known", isHeadliner: true, sortOrder: 0 },
      ],
    }
    const knownBandIds = new Set(["band-known", "band-old-support"])

    const makeAdapter = (target: typeof state) => ({
      userConcert: {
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
          for (const row of data) {
            if (!knownBandIds.has(row.bandId)) {
              throw new Error(
                "Foreign key constraint violated on the constraint: `concert_band_bandId_fkey`"
              )
            }
          }
          target.headliners = data
          return { count: data.length }
        }),
      },
      concert: {
        update: vi.fn(async ({ data }: any) => {
          if (data.venue !== undefined) target.venue = data.venue
          return {}
        }),
      },
    })

    const liveAdapter = makeAdapter(state)
    vi.mocked(prisma.userConcert.update).mockImplementation(
      liveAdapter.userConcert.update as any
    )
    vi.mocked(prisma.concertBand.deleteMany).mockImplementation(
      liveAdapter.concertBand.deleteMany as any
    )
    vi.mocked(prisma.concertBand.createMany).mockImplementation(
      liveAdapter.concertBand.createMany as any
    )
    vi.mocked(prisma.concert.update).mockImplementation(
      liveAdapter.concert.update as any
    )
    vi.mocked(prisma.$transaction).mockImplementation(async (callback: any) => {
      const staged = structuredClone(state)
      const tx = makeAdapter(staged)
      const res = await callback(tx as any)
      Object.assign(state, staged)
      return res
    })

    vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce({
      id: "att-atomic",
      userId,
      concertId,
      cost: state.cost,
      notes: null,
      supportingActIds: state.supportingActIds,
    } as any)
    vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce({
      id: concertId,
      date: new Date("2024-08-10T00:00:00.000Z"),
      latitude: 52.52,
      longitude: 13.4,
      venue: state.venue,
      normalizedCity: "Berlin",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [
        {
          bandId: "band-known",
          isHeadliner: true,
          sortOrder: 0,
          band: existingBand,
        },
      ],
      _count: { attendees: 1 },
    } as any)

    await expect(
      updateConcert(concertId, userId, {
        venue: "Updated Venue",
        cost: 99,
        bandIds: [
          { bandId: "band-does-not-exist", isHeadliner: true },
          { bandId: "band-known", isHeadliner: false },
        ],
      })
    ).rejects.toThrow("Foreign key constraint violated")

    // Every write must be rolled back: original headliners, support acts, cost, and venue stay intact.
    expect(state.headliners).toEqual([
      { concertId, bandId: "band-known", isHeadliner: true, sortOrder: 0 },
    ])
    expect(state.supportingActIds).toEqual([
      { bandId: "band-old-support", sortOrder: 0 },
    ])
    expect(state.cost).toBe(20)
    expect(state.venue).toBe("Original Venue")
  })

  describe("moving the user to a matching concert", () => {
    const userId = "user-move"
    const band = mkBand("band-1", "Band 1", "band-1")
    const attendance = {
      id: "att-move",
      userId,
      concertId: "c-move",
      cost: 40,
      notes: "note",
      supportingActIds: [],
    }
    const concert = (attendees: number) => ({
      id: "c-move",
      date: new Date("2024-06-01T00:00:00.000Z"),
      latitude: 52.52,
      longitude: 13.4,
      venue: "Old Venue",
      normalizedCity: "Berlin",
      isFestival: false,
      festivalId: null,
      festival: null,
      bands: [{ bandId: "band-1", isHeadliner: true, sortOrder: 0, band }],
      attendees: [attendance],
      _count: { attendees },
    })

    /** A client of its own, so a write that bypasses the transaction shows. */
    function failingMoveTx() {
      return {
        userConcert: {
          create: vi.fn().mockResolvedValue({}),
          delete: vi.fn().mockResolvedValue({}),
          count: vi.fn().mockResolvedValue(0),
        },
        concert: {
          delete: vi.fn().mockRejectedValue(new Error("move failed")),
        },
      }
    }

    function expectMoveInside(tx: ReturnType<typeof failingMoveTx>) {
      expect(tx.userConcert.create).toHaveBeenCalledTimes(1)
      expect(tx.userConcert.delete).toHaveBeenCalledTimes(1)
      expect(tx.concert.delete).toHaveBeenCalledTimes(1)
      expect(prisma.userConcert.create).not.toHaveBeenCalled()
      expect(prisma.userConcert.delete).not.toHaveBeenCalled()
      expect(prisma.concert.delete).not.toHaveBeenCalled()
    }

    beforeEach(() => {
      vi.mocked(prisma.userConcert.findUnique).mockReset()
      vi.mocked(prisma.concert.findUnique).mockReset()
      vi.mocked(prisma.concert.findMany)
        .mockReset()
        .mockResolvedValueOnce([{ id: "c-match" }] as any)
      vi.mocked(prisma.$transaction).mockReset()
    })

    test("runs every write of the move after a fork in one transaction", async () => {
      vi.mocked(prisma.userConcert.findUnique)
        .mockResolvedValueOnce(attendance as any)
        .mockResolvedValueOnce(null)
      vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(
        concert(2) as any
      )
      const forkTx = {
        userConcert: { delete: vi.fn() },
        concert: { create: vi.fn().mockResolvedValue(concert(1)) },
      }
      const moveTx = failingMoveTx()
      vi.mocked(prisma.$transaction)
        .mockImplementationOnce(async (callback: any) => callback(forkTx))
        .mockImplementationOnce(async (callback: any) => callback(moveTx))

      await expect(
        updateConcert("c-move", userId, { venue: "New Venue" })
      ).rejects.toThrow("move failed")

      expectMoveInside(moveTx)
    })

    test("forks when somebody joins while the location is geocoded", async () => {
      vi.mocked(prisma.concert.findMany).mockReset().mockResolvedValue([])
      vi.mocked(prisma.userConcert.findUnique).mockResolvedValueOnce(
        attendance as any
      )
      vi.mocked(prisma.concert.findUnique).mockResolvedValueOnce(
        concert(1) as any
      )
      vi.mocked(prisma.userConcert.count).mockResolvedValueOnce(2)
      const forkTx = {
        userConcert: { delete: vi.fn() },
        concert: {
          create: vi.fn().mockResolvedValue({ ...concert(1), id: "c-fork" }),
        },
      }
      vi.mocked(prisma.$transaction).mockImplementationOnce(
        async (callback: any) => callback(forkTx)
      )

      const result = await updateConcert("c-move", userId, {
        latitude: 48.1,
        longitude: 11.6,
        bandIds: [{ bandId: "band-2", isHeadliner: true }],
      })

      expect(result?.id).toBe("c-fork")
      expect(prisma.concertBand.deleteMany).not.toHaveBeenCalled()
      expect(prisma.concert.update).not.toHaveBeenCalled()
    })

    test("runs every write of the move after an update in one transaction", async () => {
      vi.mocked(prisma.userConcert.findUnique)
        .mockResolvedValueOnce(attendance as any)
        .mockResolvedValueOnce(attendance as any)
        .mockResolvedValueOnce(null)
      vi.mocked(prisma.concert.findUnique)
        .mockResolvedValueOnce(concert(1) as any)
        .mockResolvedValueOnce(concert(1) as any)
      const moveTx = failingMoveTx()
      // The venue change is a single write, so only the move opens a transaction.
      vi.mocked(prisma.$transaction).mockImplementationOnce(
        async (callback: any) => callback(moveTx)
      )

      await expect(
        updateConcert("c-move", userId, { venue: "New Venue" })
      ).rejects.toThrow("move failed")

      expectMoveInside(moveTx)
    })
  })
})
