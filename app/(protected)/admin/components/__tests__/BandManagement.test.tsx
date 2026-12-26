import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import BandManagement from "../BandManagement"

const mocks = vi.hoisted(() => ({ tab: "missing-genres" }))

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams({ tab: mocks.tab }),
}))
const showToast = vi.hoisted(() => vi.fn())
vi.mock("@/components/Toast/Toast", () => ({ useToast: () => ({ showToast }) }))

const fetchMock = vi.fn()
const band = { id: "b1", name: "Tool", slug: "tool", concertCount: 2 }

function respond(bands: unknown[]) {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
    Response.json(
      init?.method === "POST"
        ? { bandName: "Tool", queued: 1 }
        : { bands, total: bands.length }
    )
  )
}
const posted = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([url, init]) => [url, JSON.parse(init.body)])

beforeEach(() => {
  mocks.tab = "missing-genres"
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe("missing genres tab", () => {
  test("loads its own list and has an empty text", async () => {
    respond([])
    render(<BandManagement />)
    expect(await screen.findByText("No bands missing genres")).toBeVisible()
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/bands/missing-genres")
    expect(screen.getByRole("tab", { selected: true })).toHaveTextContent(
      "Missing genres"
    )
  })

  test("enriches one band including genres", async () => {
    respond([band])
    render(<BandManagement />)
    await userEvent.click(
      await screen.findByRole("button", { name: "Enrich Tool" })
    )
    await waitFor(() =>
      expect(posted()).toEqual([
        ["/api/admin/bands/b1/enrich", { imageOnly: false }],
      ])
    )
  })

  test("enriches a selection including genres", async () => {
    respond([band])
    render(<BandManagement />)
    await userEvent.click(await screen.findByLabelText("Select Tool"))
    await userEvent.click(
      screen.getByRole("button", { name: "Enrich Selected" })
    )
    await waitFor(() =>
      expect(posted()).toEqual([
        ["/api/admin/bands/bulk-enrich", { bandIds: ["b1"], imageOnly: false }],
      ])
    )
  })

  test("the image tab still refreshes images only", async () => {
    mocks.tab = "missing-images"
    respond([band])
    render(<BandManagement />)
    await userEvent.click(
      await screen.findByRole("button", { name: "Enrich Tool" })
    )
    await waitFor(() => expect(posted()[0][1]).toEqual({ imageOnly: true }))
  })
})
