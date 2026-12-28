// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"
import { BANDS_WITHOUT_GENRES } from "@/lib/bandFilters"
import { enrichBand, enrichBandData } from "@/lib/bands"

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  image: vi.fn(),
  website: vi.fn(),
  genres: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    band: {
      findUnique: mocks.findUnique,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
  },
}))
vi.mock("@/lib/concerts/read", () => ({ getConcertsByBand: vi.fn() }))
vi.mock("@/utils/musicbrainz", () => ({
  getArtistImageUrl: mocks.image,
  getArtistWebsiteUrl: mocks.website,
  getArtistGenres: mocks.genres,
}))

beforeEach(() => {
  vi.resetAllMocks()
  vi.spyOn(console, "error").mockImplementation(() => {})
  mocks.findUnique.mockResolvedValue({ websiteUrl: null, genres: [] })
  mocks.image.mockResolvedValue(null)
  mocks.website.mockResolvedValue(null)
  mocks.genres.mockResolvedValue([])
})

const run = (options?: { imageOnly?: boolean }) =>
  enrichBand("b1", "Tool", options)
const saved = () => mocks.update.mock.calls[0][0].data

describe("band enrichment", () => {
  test.each([[[]], [null]])("fills genres that are %j", async (genres) => {
    mocks.findUnique.mockResolvedValue({ websiteUrl: null, genres })
    mocks.genres.mockResolvedValue(["art rock"])
    await expect(run()).resolves.toBe(true)
    expect(mocks.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { id: "b1", ...BANDS_WITHOUT_GENRES },
      data: { genres: ["art rock"] },
    })
  })

  test("never touches existing genres", async () => {
    mocks.findUnique.mockResolvedValue({ websiteUrl: null, genres: ["doom"] })
    mocks.genres.mockResolvedValue(["art rock"])
    await run()
    expect(mocks.updateMany).not.toHaveBeenCalled()
    expect(saved()).not.toHaveProperty("genres")
  })

  test("saves image and website when no genres are found", async () => {
    mocks.image.mockResolvedValue("https://img.example/a.jpg")
    mocks.website.mockResolvedValue("https://tool.example")
    await expect(run()).resolves.toBe(true)
    expect(saved()).toEqual({
      imageEnrichedAt: expect.any(Date),
      imageUrl: "https://img.example/a.jpg",
      websiteUrl: "https://tool.example/",
    })
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })

  test("saves image and website before looking up genres", async () => {
    mocks.genres.mockImplementation(async () => {
      expect(mocks.update).toHaveBeenCalledOnce()
      return []
    })
    await run()
    expect(mocks.genres).toHaveBeenCalledOnce()
  })

  test("keeps a website that is already set", async () => {
    mocks.findUnique.mockResolvedValue({
      websiteUrl: "https://own.example",
      genres: [],
    })
    mocks.website.mockResolvedValue("https://tool.example")
    await run()
    expect(saved()).not.toHaveProperty("websiteUrl")
  })

  test("an image-only run leaves genres alone", async () => {
    await run({ imageOnly: true })
    expect(mocks.genres).not.toHaveBeenCalled()
    expect(mocks.updateMany).not.toHaveBeenCalled()
  })

  test("records the attempt when nothing is found", async () => {
    await expect(run()).resolves.toBe(false)
    expect(saved()).toEqual({ imageEnrichedAt: expect.any(Date) })
  })

  test("only the background version swallows errors", async () => {
    mocks.update.mockRejectedValue(new Error("down"))
    await expect(run()).rejects.toThrow("down")
    await expect(enrichBandData("b1", "Tool")).resolves.toBeUndefined()
  })
})
