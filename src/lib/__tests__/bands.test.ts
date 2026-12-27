// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"
import {
  BandConflictError,
  createBand,
  enrichBandData,
  getAllBands,
  getAllBandSlugs,
  getBandById,
  getBandBySlug,
  getBandBySlugLight,
  getOrCreateBand,
  searchBands,
  updateBand,
} from "@/lib/bands"
import { getConcertsByBand } from "@/lib/concerts/read"
import { cityToSlug } from "@/utils/helpers"

const {
  create,
  findFirst,
  findMany,
  findUnique,
  update,
  lastfm,
  image,
  website,
} = vi.hoisted(() => ({
  create: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  lastfm: vi.fn(),
  image: vi.fn(),
  website: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: { band: { create, findFirst, findMany, findUnique, update } },
}))
vi.mock("@/lib/concerts/read", () => ({ getConcertsByBand: vi.fn() }))
vi.mock("@/utils/lastfm", () => ({ getArtistInfo: lastfm }))
vi.mock("@/utils/musicbrainz", () => ({
  getArtistImageUrl: image,
  getArtistWebsiteUrl: website,
}))

beforeEach(() => {
  vi.resetAllMocks()
  findFirst.mockResolvedValue(null)
  findUnique.mockResolvedValue(null)
  create.mockImplementation(async ({ data }) => ({ ...data, id: "new" }))
})

describe("getOrCreateBand", () => {
  test("never resolves a different name to an old empty slug", async () => {
    findUnique.mockImplementation(async ({ where }) =>
      where.slug === "" ? { id: "old", name: "Ария", slug: "" } : null
    )
    const band = await getOrCreateBand("日本語", "u1")
    expect(band.name).toBe("日本語")
    expect(band.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ createdById: "u1", slug: band.slug }),
    })
  })

  test("keeps a matching band's custom or backfilled URL", async () => {
    findFirst.mockResolvedValue({ id: "old", name: "Ария", slug: "aria" })
    const band = await getOrCreateBand("АРИЯ")
    expect(band.id).toBe("old")
    expect(band.url).toBe("/band/aria/")
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { name: { in: ["АРИЯ"], mode: "insensitive" } },
      })
    )
    expect(create).not.toHaveBeenCalled()
  })

  test("does not confuse two names with the same Latin part", async () => {
    findUnique.mockResolvedValue({ id: "old", name: "A東京", slug: "a" })
    create.mockRejectedValueOnce({ code: "P2002" })
    const band = await getOrCreateBand("A北京")
    expect(band.name).toBe("A北京")
    expect(band.slug).not.toBe("a")
  })

  test("reuses the winner of a race without replacing its URL", async () => {
    create.mockRejectedValueOnce({ code: "P2002" })
    findUnique.mockResolvedValue({
      id: "old",
      name: "MÖTÖRHEAD",
      slug: "moetoerhead",
    })
    expect((await getOrCreateBand("Mötörhead")).id).toBe("old")
  })

  test("uses the same fallback for concurrent creates and imports", async () => {
    const explicit = await createBand({ name: "Ария" })
    const imported = await getOrCreateBand(" АРИЯ ")
    expect(imported.slug).toBe(explicit.slug)
    expect(cityToSlug("Ария")).toBe("")
  })

  test("bounds retries even when fallback URLs are taken", async () => {
    create.mockRejectedValue({ code: "P2002" })
    findUnique.mockResolvedValue({ id: "old", name: "other" })
    await expect(getOrCreateBand("中文")).rejects.toBeInstanceOf(
      BandConflictError
    )
    const slugs = create.mock.calls.map(([{ data }]) => data.slug)
    expect(new Set(slugs).size).toBe(3)
  })

  test("does not retry unrelated failures", async () => {
    create.mockRejectedValue(new Error("down"))
    await expect(getOrCreateBand("唐朝")).rejects.toThrow("down")
    expect(create).toHaveBeenCalledTimes(1)
  })
})

describe("band links", () => {
  test("uses the stored slug on the band page, in searches and for concerts", async () => {
    const band = await createBand({ name: "唐朝" })
    findUnique.mockResolvedValue(band)
    findMany.mockResolvedValue([band])
    expect(await getBandBySlugLight(band.slug)).toMatchObject(band)
    expect(findUnique).toHaveBeenCalledWith({ where: { slug: band.slug } })
    expect(await getBandBySlug(band.slug)).toMatchObject(band)
    expect(await getBandById(band.id)).toMatchObject(band)
    expect(await getAllBands()).toMatchObject([band])
    expect(await getAllBandSlugs()).toEqual([band.slug])
    expect(await searchBands("唐朝")).toMatchObject([band])
    expect(getConcertsByBand).toHaveBeenCalledWith(band.slug)
  })

  test("does not invent a band for a missing link", async () => {
    expect(await getBandBySlugLight("missing")).toBeNull()
    expect(await getBandBySlug("missing")).toBeNull()
    expect(await getBandById("missing")).toBeNull()
    expect(await updateBand("missing", { name: "雨" })).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })

  test("keeps the existing slug after an admin renames a band", async () => {
    const band = { id: "b1", name: "Rain", slug: "rain" }
    findUnique.mockResolvedValue(band)
    update.mockResolvedValue({ ...band, name: "雨" })
    const changes = { name: "雨", updatedById: "admin" }
    const renamed = await updateBand(band.slug, changes)
    expect(renamed?.url).toBe("/band/rain/")
    expect(update).toHaveBeenCalledWith({
      where: { slug: "rain" },
      data: changes,
    })
  })

  test.each([true, false])(
    "enrichment only updates metadata (imageOnly: %s)",
    async (imageOnly) => {
      const band = await getOrCreateBand("日本語")
      if (!imageOnly) {
        image.mockResolvedValue("https://example.org/image")
        website.mockResolvedValue("https://example.org")
        lastfm.mockResolvedValue({
          url: "https://last.fm/music/test",
          genres: ["Rock"],
        })
      }
      await enrichBandData(band.id, band.name, { imageOnly })
      expect(image).toHaveBeenCalledWith(band.name)
      expect(update).toHaveBeenCalledWith({
        where: { id: band.id },
        data: expect.objectContaining({ imageEnrichedAt: expect.any(Date) }),
      })
      expect(update.mock.calls[0][0].data).not.toHaveProperty("slug")
    }
  )
})
