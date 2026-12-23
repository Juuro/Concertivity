import { beforeEach, describe, expect, test, vi } from "vitest"
import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ToastProvider } from "@/components/Toast/Toast"
import ConcertListInfinite from "../ConcertListInfinite"
import type { TransformedConcert } from "@/lib/concerts/types"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: null }),
  useTypedSession: () => ({ data: null }),
}))

vi.mock("../../ConcertCard/concertCard", () => ({
  default: ({ concert }: { concert: { id: string } }) => <li>{concert.id}</li>,
}))

const fetchMock = vi.fn()
let intersect: () => void

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockResolvedValue({
    ok: false,
    status: 429,
    json: async () => ({ error: "rate_limited", retryAfterSeconds: 60 }),
  })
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

describe("ConcertListInfinite when refused", () => {
  test("shows the wait, does not retry on scroll, retries on click", async () => {
    render(
      <ToastProvider>
        <ConcertListInfinite
          initialConcerts={[]}
          initialNextCursor="c1"
          initialHasMore
          initialHasPrevious={false}
        />
      </ToastProvider>
    )
    await act(async () => intersect())
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please wait about 1 minute"
    )
    await act(async () => intersect())
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test("keeps the list and retries newer concerts only on click", async () => {
    render(
      <ToastProvider>
        <ConcertListInfinite
          initialConcerts={[{ id: "loaded" } as TransformedConcert]}
          initialNextCursor={null}
          initialHasMore={false}
          initialHasPrevious
        />
      </ToastProvider>
    )
    await userEvent.click(
      screen.getByRole("button", { name: /newer|recent|earlier/i })
    )
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Please wait about 1 minute"
    )
    expect(screen.getByText("loaded")).toBeInTheDocument()
    await act(async () => intersect?.())
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test.each([
    ["a server error", { status: 500, json: async () => ({}) }],
    ["a 429 without a body", { status: 429, json: async () => null }],
  ])("stops loading on its own after %s", async (_, response) => {
    fetchMock.mockResolvedValue({ ok: false, ...response })
    render(
      <ToastProvider>
        <ConcertListInfinite
          initialConcerts={[]}
          initialNextCursor="c1"
          initialHasMore
          initialHasPrevious={false}
        />
      </ToastProvider>
    )
    await act(async () => intersect())
    const calls = fetchMock.mock.calls.length
    await act(async () => intersect())
    expect(fetchMock).toHaveBeenCalledTimes(calls)
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(
      screen.getByRole("button", { name: "Try again" })
    ).toBeInTheDocument()
  })

  test("repeated refused clicks keep one message", async () => {
    render(
      <ToastProvider>
        <ConcertListInfinite
          initialConcerts={[{ id: "loaded" } as TransformedConcert]}
          initialNextCursor={null}
          initialHasMore={false}
          initialHasPrevious
        />
      </ToastProvider>
    )
    const button = screen.getByRole("button", { name: /more recent/i })
    await userEvent.click(button)
    await userEvent.click(button)
    expect(screen.getAllByRole("alert")).toHaveLength(1)
  })
})
