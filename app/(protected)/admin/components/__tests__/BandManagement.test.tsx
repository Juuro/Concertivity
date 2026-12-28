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
/** Lists the bands; any other request gets the given answer. */
function answerActions(bands: unknown[], body: unknown, status = 200) {
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
    init?.method
      ? Response.json(body, { status })
      : Response.json({ bands, total: bands.length })
  )
}
const click = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }))
const posted = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === "POST")
    .map(([url, init]) => [url, JSON.parse(init.body)])

beforeEach(() => {
  mocks.tab = "missing-genres"
  fetchMock.mockReset()
  showToast.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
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

describe("tabs", () => {
  test.each([
    ["missing-images", "/api/admin/bands/missing-images", /missing images/],
    [
      "enrichment-failed",
      "/api/admin/bands/enrichment-failed",
      /failed enrichment/,
    ],
    ["orphaned", "/api/bands/orphans", /No orphaned bands/],
    ["unknown", "/api/admin/bands/missing-images", /missing images/],
  ])("%s loads %s", async (tab, url, emptyText) => {
    mocks.tab = tab
    respond([])
    render(<BandManagement />)
    expect(await screen.findByText(emptyText)).toBeVisible()
    expect(fetchMock).toHaveBeenCalledWith(url)
  })

  test("arrow keys move through the tabs and wrap around", async () => {
    mocks.tab = "unknown"
    respond([])
    render(<BandManagement />)
    const selected = () => screen.getByRole("tab", { selected: true })
    await userEvent.click(selected())

    await userEvent.keyboard("{ArrowLeft}")
    expect(selected()).toHaveTextContent("Orphaned Bands")
    expect(selected()).toHaveFocus()
    await userEvent.keyboard("{ArrowRight}")
    expect(selected()).toHaveTextContent("Missing Images")
    expect(selected()).toHaveFocus()
    await userEvent.keyboard("{Enter}a")
    expect(selected()).toHaveTextContent("Missing Images")
    expect(await screen.findByText("No bands missing images")).toBeVisible()
  })

  test("reports a list that cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    fetchMock.mockResolvedValue(new Response("", { status: 500 }))
    render(<BandManagement />)
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        message: "Failed to fetch bands",
        type: "error",
      })
    )
  })
})

describe("selection", () => {
  test("selects one, all and none", async () => {
    respond([band, { ...band, id: "b2", name: "Muse", createdBy: "Ann" }])
    render(<BandManagement />)
    const all = await screen.findByLabelText("Select all (2 total)")
    expect(screen.getByText(/Created by Ann/)).toBeVisible()

    await userEvent.click(all)
    expect(screen.getByText("2 selected")).toBeVisible()
    await userEvent.click(screen.getByLabelText("Select Muse"))
    expect(screen.getByText("1 selected")).toBeVisible()
    await userEvent.click(all)
    await userEvent.click(all)
    expect(screen.queryByText(/ selected$/)).not.toBeInTheDocument()

    await userEvent.click(screen.getByLabelText("Select Tool"))
    await click("Clear Selection")
    expect(screen.getByLabelText("Select Tool")).not.toBeChecked()
  })

  test("orphaned bands cannot be enriched", async () => {
    mocks.tab = "orphaned"
    respond([band])
    render(<BandManagement />)
    await userEvent.click(await screen.findByLabelText("Select Tool"))
    expect(
      screen.queryByRole("button", { name: /Enrich/ })
    ).not.toBeInTheDocument()
  })
})

describe("enrichment result", () => {
  test("an enriched band leaves the list", async () => {
    respond([band])
    render(<BandManagement />)
    await click("Enrich Tool")
    expect(
      await screen.findByText("No bands missing genres", {}, { timeout: 3000 })
    ).toBeVisible()
    expect(showToast).toHaveBeenCalledWith({
      message: "Enrichment queued for Tool",
      type: "success",
    })
  })

  test("an enriched selection leaves the list", async () => {
    respond([band])
    render(<BandManagement />)
    await userEvent.click(await screen.findByLabelText("Select Tool"))
    await click("Enrich Selected")
    expect(
      await screen.findByText("No bands missing genres", {}, { timeout: 3000 })
    ).toBeVisible()
  })

  test("a failure is reported and the band stays", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    answerActions([band], {}, 500)
    render(<BandManagement />)
    await click("Enrich Tool")
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        message: "Failed to enrich band",
        type: "error",
      })
    )
    await userEvent.click(screen.getByLabelText("Select Tool"))
    await click("Enrich Selected")
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        message: "Failed to bulk enrich bands",
        type: "error",
      })
    )
    expect(screen.getByRole("link", { name: "Tool" })).toBeVisible()
    expect(screen.getByRole("button", { name: "Enrich Tool" })).toBeEnabled()
  })
})

describe("deletion", () => {
  const deleted = () =>
    fetchMock.mock.calls
      .filter(([, init]) => init?.method === "DELETE")
      .map(([url]) => url)
  const answer = (...replies: boolean[]) => {
    const confirm = vi.fn(() => replies.shift() ?? false)
    vi.stubGlobal("confirm", confirm)
    return confirm
  }

  test("does nothing without confirmation", async () => {
    answer(false)
    respond([band])
    render(<BandManagement />)
    await click("Delete Tool")
    expect(deleted()).toEqual([])
  })

  test("removes the band from the list", async () => {
    answer(true)
    answerActions([band], { band: { name: "Tool" } })
    render(<BandManagement />)
    await click("Delete Tool")
    expect(await screen.findByText("No bands missing genres")).toBeVisible()
    expect(deleted()).toEqual(["/api/admin/bands/b1"])
  })

  test("forces the deletion of a band with concerts only when asked to", async () => {
    const confirm = answer(true, false)
    answerActions([band], { concertCount: 2 }, 400)
    render(<BandManagement />)
    await click("Delete Tool")
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(2))
    expect(deleted()).toEqual(["/api/admin/bands/b1"])

    answer(true, true, true)
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("?force=true")
        ? Response.json({ band: { name: "Tool" } })
        : Response.json({ concertCount: 2 }, { status: 400 })
    )
    await click("Delete Tool")
    expect(await screen.findByText("No bands missing genres")).toBeVisible()
    expect(deleted().at(-1)).toBe("/api/admin/bands/b1?force=true")
  })

  test.each([
    [{ error: "Band not found" }, "Band not found"],
    [{}, "Failed to delete band"],
  ])("reports the failure %j", async (body, message) => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    answer(true)
    answerActions([band], body, 500)
    render(<BandManagement />)
    await click("Delete Tool")
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({ message, type: "error" })
    )
    expect(screen.getByRole("link", { name: "Tool" })).toBeVisible()
  })
})
