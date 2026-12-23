import { isValidElement, type ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import type { TransformedConcert } from "@/lib/concerts/types"
import PublicProfilePage from "./page"

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => ({
        id: "alice-id",
        name: "Alice",
        username: "alice",
        image: null,
        isPublic: true,
        hideLocationPublic: mocks.hide.location,
        hideCostPublic: true,
        currency: "EUR",
      })),
    },
    concert: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock("@/lib/concerts/pagination", () => ({
  getConcertsPaginated: vi.fn(async () => ({
    items: [mocks.concert()],
    nextCursor: null,
    hasMore: false,
    hasPrevious: false,
  })),
}))
vi.mock("@/lib/concerts/read", () => ({
  getUserConcerts: vi.fn(async () => [mocks.concert()]),
}))
vi.mock("@/lib/concerts/stats", () => ({
  getUserConcertStatistics: vi.fn(async () => null),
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
  concert: (): TransformedConcert => ({
    id: "c1",
    date: "2000-01-01T20:00:00.000Z",
    city: { lat: 52.52, lon: 13.405 },
    venue: "Secret Venue",
    bands: [],
    isFestival: false,
    festival: null,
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
      /Secret note|49\.50|Secret Venue|Secretcity|52\.52/
    )
  })

  it("keeps a visible location but still strips notes and hidden cost", async () => {
    mocks.hide.location = false

    const sent = await render()

    expect(sent).toContain("Secret Venue")
    expect(sent).not.toMatch(/Secret note|49\.50/)
  })
})
