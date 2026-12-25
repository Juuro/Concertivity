import { beforeEach, describe, expect, test, vi } from "vitest"
import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ConcertListInfinite from "../ConcertListInfinite"
import type { TransformedConcert } from "@/lib/concerts/types"

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams("cursor=old"),
}))
vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: { user: { id: "u1" } } }),
}))
vi.mock("../../ConcertCard/concertCard", () => ({
  default: ({
    concert,
    showEditButton,
  }: {
    concert: { id: string }
    showEditButton: boolean
  }) => (
    <li>
      {concert.id}
      {showEditButton && " (editable)"}
    </li>
  ),
}))

const fetchMock = vi.fn()
let intersect: () => void

beforeEach(() => {
  fetchMock.mockReset()
  replace.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = () => callback([{ isIntersecting: true }])
      }
      observe() {}
      disconnect() {}
    }
  )
})

const loaded = { id: "loaded" } as TransformedConcert

describe("ConcertListInfinite loading", () => {
  test("appends the next page and ends the list", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        items: [{ id: "next" }],
        nextCursor: null,
        hasMore: false,
      })
    )
    render(
      <ConcertListInfinite
        initialConcerts={[loaded]}
        initialNextCursor="c1"
        initialHasMore
        initialHasPrevious={false}
        filterParams={{ year: "2025" }}
        profileUserId="u1"
      />
    )
    await act(async () => intersect())
    expect(screen.getByText("next (editable)")).toBeInTheDocument()
    expect(screen.getByText("No more concerts to load")).toBeInTheDocument()
    expect(fetchMock.mock.calls[0][0]).toContain("year=2025")
    expect(replace).toHaveBeenCalledWith("?cursor=next", { scroll: false })
  })

  test("prepends newer concerts once and drops the cursor", async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        items: [{ id: "newer" }, { id: "loaded" }],
        hasPrevious: false,
      })
    )
    render(
      <ConcertListInfinite
        initialConcerts={[loaded]}
        initialNextCursor={null}
        initialHasMore={false}
        initialHasPrevious
      />
    )
    await userEvent.click(screen.getByRole("button", { name: /more recent/i }))
    expect(screen.getAllByRole("listitem")).toHaveLength(2)
    expect(replace).toHaveBeenCalledWith("?", { scroll: false })
  })

  test("reports both directions after a second network failure", async () => {
    fetchMock.mockRejectedValue(new Error("offline"))
    render(
      <ConcertListInfinite
        initialConcerts={[loaded]}
        initialNextCursor="c1"
        initialHasMore
        initialHasPrevious
      />
    )
    await act(async () => intersect())
    expect(screen.getByText("Failed to load more concerts")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: /more recent/i }))
    expect(
      screen.getByText("Failed to load more recent concerts")
    ).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })
})
