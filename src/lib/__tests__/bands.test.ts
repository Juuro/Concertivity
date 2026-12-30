// @vitest-environment node
import { beforeEach, describe, expect, test, vi } from "vitest"
import { bandSlug, bandSlugs } from "@/lib/bandSlug"
import {
  createBand,
  findBandByName,
  freeBandSlug,
  getAllBands,
  getAllBandSlugs,
  getBandById,
  getBandBySlug,
  getBandBySlugLight,
  getOrCreateBand,
  searchBands,
  updateBand,
} from "@/lib/bands"
import { isSameArtistName } from "@/utils/artistName"

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(),
  findUnique: vi.fn(),
  queryRaw: vi.fn(),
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
    $queryRaw: mocks.queryRaw,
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

describe("bands by name", () => {
  let table: (typeof row)[]
  const store = (name: string, slug: string) => {
    if (table.some((b) => b.slug === slug)) throw { code: "P2002" }
    const added = { ...row, id: `id-${table.length}`, name, slug }
    table.push(added)
    return added
  }

  // A small stand-in for the table, with its unique slugs.
  beforeEach(() => {
    table = []
    mocks.findMany.mockImplementation(async ({ where }) =>
      table.filter((b) => where.slug.in.includes(b.slug))
    )
    mocks.findUnique.mockImplementation(
      async ({ where }) => table.find((b) => b.id === where.id) ?? null
    )
    mocks.queryRaw.mockImplementation(async (_sql, ...values) =>
      table.filter((b) => isSameArtistName(b.name, values.at(-1)))
    )
    mocks.create.mockImplementation(async ({ data }) =>
      store(data.name, data.slug)
    )
  })

  describe("findBandByName", () => {
    test.each([
      ["tool", "Tool", "tool"],
      ["Tőke", "Tőke", "t-ke"],
      ["Guns N’ Roses", "Guns N' Roses", "guns-n-roses"],
      ["АРИЯ", "Ария", ""],
      ["A", "A", bandSlugs("A")[1]],
    ])(
      "finds %s by slug, without the name query",
      async (typed, name, slug) => {
        store(name, slug)
        expect((await findBandByName(typed))?.name).toBe(name)
        expect(mocks.queryRaw).not.toHaveBeenCalled()
      }
    )

    test.each([
      ["Tűke", "Tőke", "t-ke"],
      ["A", "A東京", "a"],
      ["Chk Chk Chk", "!!!", "chk-chk-chk"],
      ["Ари_", "Ария", "aria"],
    ])("for %s, does not return %s", async (typed, name, slug) => {
      store(name, slug)
      await expect(findBandByName(typed)).resolves.toBeNull()
    })

    test("finds a band with an unrelated slug by its name", async () => {
      store("Ария", "aria")
      expect((await findBandByName("АРИЯ"))?.slug).toBe("aria")
    })

    test("takes names that differ only in punctuation for one band", async () => {
      store("AC/DC", "ac-dc")
      expect((await findBandByName("AC DC"))?.name).toBe("AC/DC")
    })

    test("prefers the band with the same name", async () => {
      store("AC/DC", "ac-dc")
      store("AC DC", "other")
      expect((await findBandByName("AC DC"))?.slug).toBe("other")
    })

    test("ignores a query result with another name", async () => {
      mocks.queryRaw.mockResolvedValue([store("Korn", "korn")])
      await expect(findBandByName("Tool")).resolves.toBeNull()
    })
  })

  test("freeBandSlug skips slugs that are taken", async () => {
    const [usual, second, third] = bandSlugs("A")
    await expect(freeBandSlug("A")).resolves.toBe(usual)
    store("A東京", usual)
    await expect(freeBandSlug("A")).resolves.toBe(second)
    store("A北京", second)
    await expect(freeBandSlug("A")).resolves.toBe(third)
    store("Ария", third)
    await expect(freeBandSlug("A")).resolves.toBe(third)
  })

  test("freeBandSlug returns the slug of the band itself", async () => {
    const [usual, second] = bandSlugs("A")
    store("A東京", usual)
    store("a", second)
    await expect(freeBandSlug("A")).resolves.toBe(second)
  })

  describe("getOrCreateBand", () => {
    test("creates a band only when it does not exist", async () => {
      const created = await getOrCreateBand("Tool", "u1")
      expect(mocks.create).toHaveBeenCalledWith({
        data: { name: "Tool", slug: "tool", createdById: "u1" },
      })
      await expect(getOrCreateBand("Tool", "u1")).resolves.toEqual(created)
      expect(mocks.create).toHaveBeenCalledTimes(1)
    })

    const names = ["Ария", "日本語", "!!!", "A東京", "A北京", "Tőke", "Tűke"]
    test.each([
      ["given", names],
      ["reverse", [...names].reverse()],
    ])("keeps all names apart, in %s order", async (_order, list) => {
      const ids: string[] = []
      for (const name of [...list, ...list]) {
        const found = await getOrCreateBand(name)
        expect(found.name).toBe(name)
        ids.push(found.id)
      }
      expect(ids.slice(7)).toEqual(ids.slice(0, 7))
      expect(new Set(table.map((b) => b.slug)).size).toBe(7)
      expect(table).toHaveLength(7)
    })

    test("gives a band another slug when an older one holds it", async () => {
      store("A東京", "a")
      const created = await getOrCreateBand("A")
      expect(created).toMatchObject({ name: "A", slug: bandSlugs("A")[1] })
      await expect(getOrCreateBand("A")).resolves.toEqual(created)
      expect(table).toHaveLength(2)
    })

    test("gives a band another slug when a renamed one holds it", async () => {
      store("Кино", bandSlug("Ария"))
      const created = await getOrCreateBand("Ария")
      expect(created).toMatchObject({
        name: "Ария",
        slug: bandSlugs("Ария")[2],
      })
      expect(table[0].slug).toBe(bandSlug("Ария"))
    })

    test("keeps punctuation variants together under another slug", async () => {
      store("44東京", "44")
      const created = await getOrCreateBand("44")
      await expect(getOrCreateBand("+44")).resolves.toEqual(created)
      expect(table).toHaveLength(2)
    })

    test.each(["Tool", "Ария"])(
      "does not store %s twice when it is added between the lookups",
      async (name) => {
        mocks.queryRaw.mockImplementationOnce(async () => {
          store(name, bandSlug(name))
          return []
        })
        expect((await getOrCreateBand(name)).id).toBe("id-0")
        expect(table).toHaveLength(1)
      }
    )

    test("uses the band that somebody else added meanwhile", async () => {
      mocks.create.mockImplementation(async ({ data }) => {
        store(data.name, data.slug)
        throw { code: "P2002" }
      })
      expect((await getOrCreateBand("Ария")).name).toBe("Ария")
      expect(table).toHaveLength(1)
    })

    test.each([{ code: "P2002" }, new Error("down")])(
      "passes on a failure that leaves no band: %s",
      async (error) => {
        mocks.create.mockRejectedValue(error)
        await expect(getOrCreateBand("Ария")).rejects.toBe(error)
      }
    )
  })
})
