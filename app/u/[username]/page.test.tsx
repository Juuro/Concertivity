import { isValidElement, type ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import type { TransformedConcert } from "@/lib/concerts/types"
import { baseOpenGraph } from "@/utils/seo"
import PublicProfilePage, { generateMetadata } from "./page"

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => ({
        id: "alice-id",
        name: mocks.profile.name,
        username: "alice",
        image: mocks.profile.image,
        isPublic: mocks.profile.isPublic,
        hideLocationPublic: mocks.hide.location,
        hideCostPublic: true,
        currency: "EUR",
      })),
    },
    concert: {
      findMany: vi.fn(async () => [{ date: "2000-01-01T20:00:00.000Z" }]),
    },
  },
}))
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND")
  }),
}))
vi.mock("@/lib/concerts/pagination", () => ({
  getConcertsPaginated: vi.fn(async () => ({
    items: mocks.data.empty ? [] : [mocks.concert()],
    nextCursor: null,
    hasMore: false,
    hasPrevious: false,
  })),
}))
vi.mock("@/lib/concerts/read", () => ({
  getUserConcerts: vi.fn(async () => [mocks.concert()]),
}))
vi.mock("@/lib/concerts/stats", () => ({
  getUserConcertStatistics: vi.fn(async () => mocks.data.statistics),
  getUserConcertCounts: vi.fn(async () => ({ past: 1, future: 0 })),
  getUserUniqueBandCount: vi.fn(async () => 1),
}))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/components/Header/header", () => ({ default: () => null }))
vi.mock("@/components/ConcertList/ConcertListInfinite", () => ({
  default: () => null,
}))
vi.mock("@/components/StatisticsWidget/StatisticsWidgetServer", () => ({
  default: () => null,
}))
vi.mock("@/components/StatCard/StatCard", () => ({ default: () => null }))
vi.mock("@/components/ConcertCount/concertCount", () => ({
  default: () => null,
}))
vi.mock("@/components/MapClient", () => ({ default: () => null }))

const mocks = vi.hoisted(() => ({
  hide: { location: true },
  profile: {
    isPublic: true,
    image: null as string | null,
    name: "Alice" as string | null,
  },
  data: {
    empty: false,
    statistics: null as { totalPast: number } | null,
    festivalUrl: null as string | null,
  },
  concert: (): TransformedConcert => ({
    id: "c1",
    date: "2000-01-01T20:00:00.000Z",
    city: { lat: 52.52, lon: 13.405 },
    venue: "Secret Venue",
    bands: [{ id: "b1", name: "Band", slug: "band", url: "/band/band" }],
    isFestival: true,
    festival: {
      fields: { name: "Secret Fest", url: mocks.data.festivalUrl ?? undefined },
    },
    fields: { geocoderAddressFields: { _normalized_city: "Secretcity" } },
    attendance: {
      id: "uc1",
      userId: "alice-id",
      cost: "49.50",
      notes: "Secret note",
    },
    cost: "49.50",
  }),
}))

/** Every prop the page hands to its children, as the browser would get them. */
function serializedProps(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(serializedProps).join("")
  if (!isValidElement(node)) return ""
  const { children, ...props } = node.props as { children?: ReactNode }
  return JSON.stringify(props) + serializedProps(children)
}

async function render() {
  return serializedProps(
    await PublicProfilePage({
      params: Promise.resolve({ username: "alice" }),
      searchParams: Promise.resolve({}),
    })
  )
}

describe("public profile page privacy", () => {
  it("sends no notes, hidden cost or hidden location to the client", async () => {
    mocks.hide.location = true

    const sent = await render()

    expect(sent).toContain('"id":"c1"')
    expect(sent).not.toMatch(
      /Secret note|49\.50|Secret Venue|Secretcity|Secret Fest|52\.52/
    )
  })

  it("keeps a visible location but still strips notes and hidden cost", async () => {
    mocks.hide.location = false

    const sent = await render()

    expect(sent).toContain("Secret Venue")
    expect(sent).not.toMatch(/Secret note|49\.50/)
  })
})

describe("public profile visibility", () => {
  const params = Promise.resolve({ username: "alice" })

  it("titles a public profile with the owner's name", async () => {
    mocks.profile.isPublic = true

    const metadata = await generateMetadata({ params })

    expect(metadata.title).toBe("Alice's concert history")
  })

  it("returns not found for a non-public user", async () => {
    mocks.profile.isPublic = false

    await expect(render()).rejects.toThrow("NOT_FOUND")
    expect(await generateMetadata({ params })).toEqual({
      title: "Profile Not Found",
    })

    mocks.profile.isPublic = true
  })

  it("shows the avatar when the user has one", async () => {
    mocks.profile.image = "https://example.com/alice.jpg"

    expect(await render()).toContain("https://example.com/alice.jpg")

    mocks.profile.image = null
  })
})

describe("public profile sections", () => {
  it("shows statistics when the widget is on and there are past concerts", async () => {
    vi.stubEnv("ENABLE_STATISTICS_WIDGET", "true")
    mocks.data.statistics = { totalPast: 7 }

    expect(await render()).toContain('"totalPast":7')

    mocks.data.statistics = null
    vi.unstubAllEnvs()
  })

  it("passes the festival link to the map", async () => {
    mocks.hide.location = false
    mocks.data.festivalUrl = "https://example.com/fest"

    expect(await render()).toContain("https://example.com/fest")

    mocks.data.festivalUrl = null
    mocks.hide.location = true
  })

  it("shows an empty state, falling back to the username", async () => {
    mocks.data.empty = true
    mocks.profile.name = null

    const metadata = await generateMetadata({
      params: Promise.resolve({ username: "alice" }),
    })
    const sent = await render()

    expect(metadata.title).toBe("alice's concert history")
    expect(sent).toContain("public-profile__empty")
    expect(sent).not.toContain('"initialConcerts"')

    mocks.data.empty = false
    mocks.profile.name = "Alice"
  })
})

describe("profile preview image", () => {
  const metadata = () =>
    generateMetadata({ params: Promise.resolve({ username: "alice" }) })

  it("uses the avatar when there is one", async () => {
    mocks.profile.image = "https://avatars.githubusercontent.com/u/1"
    const result = await metadata()
    expect(result.openGraph?.images).toEqual([{ url: mocks.profile.image }])
    expect(result.twitter).toMatchObject({ card: "summary" })
    mocks.profile.image = null
  })

  it("falls back to the default image in a wide card", async () => {
    mocks.profile.image = null
    const result = await metadata()
    expect(result.openGraph?.images).toEqual(baseOpenGraph.images)
    expect(result.twitter).toMatchObject({ card: "summary_large_image" })
  })
})
