// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"
import {
  createBand,
  getAllBands,
  getAllBandSlugs,
  getBandById,
  getBandBySlug,
  getBandBySlugLight,
  getOrCreateBand,
  searchBands,
  updateBand,
} from "@/lib/bands"

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  concerts: vi.fn(),
}))

vi.mock("@/lib/prisma", () => ({
  prisma: {
    band: {
      findMany: mocks.findMany,
      findUnique: mocks.findUnique,
      create: mocks.create,
      update: mocks.update,
    },
  },
}))
vi.mock("@/lib/concerts/read", () => ({ getConcertsByBand: mocks.concerts }))
vi.mock("@/utils/musicbrainz", () => ({}))

const row = {
  id: "b1",
  name: "Tool",
  slug: "tool",
  imageUrl: null,
  imageEnrichedAt: null,
  websiteUrl: null,
  genres: ["art rock"],
  createdById: "u1",
}
const band = {
  id: "b1",
  name: "Tool",
  slug: "tool",
  url: "/band/tool/",
  imageUrl: null,
  imageEnrichedAt: null,
  websiteUrl: null,
  genres: ["art rock"],
}
const concerts = [{ id: "c1" }]

beforeEach(() => {
  vi.resetAllMocks()
  mocks.concerts.mockResolvedValue(concerts)
})

describe("reading bands", () => {
  test("lists all bands with their concerts", async () => {
    mocks.findMany.mockResolvedValue([row])
    await expect(getAllBands()).resolves.toEqual([
      { ...band, concert: concerts },
    ])
    expect(mocks.concerts).toHaveBeenCalledWith("tool")
  })

  test.each([
    ["slug", getBandBySlug, { slug: "x" }],
    ["id", getBandById, { id: "x" }],
  ])("finds one by %s, with its concerts", async (_name, find, where) => {
    mocks.findUnique.mockResolvedValueOnce(row).mockResolvedValueOnce(null)
    await expect(find("x")).resolves.toEqual({ ...band, concert: concerts })
    expect(mocks.findUnique).toHaveBeenCalledWith({ where })
    await expect(find("x")).resolves.toBeNull()
  })

  test("the light version loads no concerts", async () => {
    mocks.findUnique.mockResolvedValueOnce(row).mockResolvedValueOnce(null)
    await expect(getBandBySlugLight("tool")).resolves.toEqual(band)
    await expect(getBandBySlugLight("tool")).resolves.toBeNull()
    expect(mocks.concerts).not.toHaveBeenCalled()
  })

  test("treats genres that were never set as none", async () => {
    mocks.findUnique.mockResolvedValue({ ...row, genres: null })
    expect((await getBandBySlugLight("tool"))?.genres).toEqual([])
  })

  test("searches names without regard to case, 10 by default", async () => {
    mocks.findMany.mockResolvedValue([row])
    await expect(searchBands("too")).resolves.toEqual([band])
    expect(mocks.findMany).toHaveBeenCalledWith({
      where: { name: { contains: "too", mode: "insensitive" } },
      take: 10,
      orderBy: { name: "asc" },
    })
  })

  test("lists all slugs", async () => {
    mocks.findMany.mockResolvedValue([{ slug: "tool" }, { slug: "muse" }])
    await expect(getAllBandSlugs()).resolves.toEqual(["tool", "muse"])
  })
})

describe("writing bands", () => {
  test("creates a band with an empty genre list unless genres are given", async () => {
    mocks.create.mockResolvedValue(row)
    const input = { name: "Tool", slug: "tool", createdById: "u1" }
    await expect(createBand(input)).resolves.toEqual(band)
    await createBand({ ...input, genres: ["doom"] })
    expect(mocks.create.mock.calls.map(([{ data }]) => data.genres)).toEqual([
      [],
      ["doom"],
    ])
  })

  test("creates a band by name only when it does not exist", async () => {
    mocks.findUnique.mockResolvedValueOnce(row)
    await expect(getOrCreateBand("Tool", "u1")).resolves.toEqual(band)
    expect(mocks.create).not.toHaveBeenCalled()

    mocks.findUnique.mockResolvedValueOnce(null)
    mocks.create.mockResolvedValue(row)
    await expect(getOrCreateBand("Tool", "u1")).resolves.toEqual(band)
    expect(mocks.create).toHaveBeenCalledWith({
      data: { name: "Tool", slug: "tool", createdById: "u1" },
    })
  })

  test("changes only the fields that are given; null clears one", async () => {
    mocks.findUnique.mockResolvedValue(row)
    mocks.update.mockResolvedValue(row)
    await expect(updateBand("tool", { imageUrl: null })).resolves.toEqual(band)
    await updateBand("tool", {
      name: "TOOL",
      websiteUrl: "https://tool.example",
      updatedById: "a1",
    })
    expect(mocks.update.mock.calls.map(([{ data }]) => data)).toEqual([
      { imageUrl: null },
      { name: "TOOL", websiteUrl: "https://tool.example", updatedById: "a1" },
    ])
  })

  test("does not update an unknown band", async () => {
    mocks.findUnique.mockResolvedValue(null)
    await expect(updateBand("nobody", { name: "X" })).resolves.toBeNull()
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
