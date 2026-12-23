import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ConcertForm from "../ConcertForm"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}))
vi.mock("@/components/VenueAutocomplete/VenueAutocomplete", () => ({
  default: () => null,
}))
// Stands for the band field: one button per name to create.
vi.mock("@/components/BandAutocomplete", () => ({
  default: ({
    onCreateBand,
    restoredSearch,
    selectedBands,
    onBandsChange,
  }: {
    onCreateBand: (name: string) => Promise<void>
    restoredSearch: { name: string } | null
    selectedBands: { bandId: string; name: string }[]
    onBandsChange: (bands: unknown[]) => void
  }) => (
    <>
      <ul>
        {selectedBands.map((band) => (
          <li key={band.bandId}>{band.name}</li>
        ))}
      </ul>
      <button type="button" onClick={() => onBandsChange(selectedBands)}>
        change bands
      </button>
      <button type="button" onClick={() => onCreateBand("Tool")}>
        create Tool
      </button>
      <output>{restoredSearch?.name}</output>
    </>
  ),
}))

const fetchMock = vi.fn()
const refused = () =>
  Response.json(
    { error: "rate_limited", retryAfterSeconds: 60 },
    { status: 429 }
  )
const concert = {
  id: "c1",
  date: "2025-06-14",
  venue: "Columbiahalle",
  latitude: 52.5,
  longitude: 13.4,
  cost: "49",
  isFestival: false,
  bands: [{ bandId: "b1", name: "Korn", isHeadliner: true }],
}

beforeEach(() => {
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => refused())
  vi.stubGlobal("fetch", fetchMock)
  vi.stubGlobal(
    "confirm",
    vi.fn(() => true)
  )
})

const show = () => render(<ConcertForm mode="edit" concert={concert} />)
const wait = () => screen.findByText(/Please wait about 1 minute/)

describe("ConcertForm when refused", () => {
  test("save shows the wait and keeps the typed values", async () => {
    show()
    const cost = screen.getByLabelText(/Ticket Cost/)
    await userEvent.clear(cost)
    await userEvent.type(cost, "55")
    await userEvent.click(screen.getByRole("button", { name: /update|save/i }))
    expect(await wait()).toBeInTheDocument()
    expect(cost).toHaveValue(55)
  })

  test("delete shows the wait", async () => {
    show()
    await userEvent.click(screen.getByRole("button", { name: "Delete" }))
    expect(await wait()).toBeInTheDocument()
  })

  test("band creation shows the wait, restores the name, then clears", async () => {
    show()
    // The name check is refused too and stays silent.
    await userEvent.click(screen.getByRole("button", { name: "create Tool" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Please wait")
    expect(screen.getByRole("status")).toHaveTextContent("Tool")

    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith("/api/bands/validate")
        ? refused()
        : Response.json({ id: "b2", name: "Tool", slug: "tool" })
    )
    await userEvent.click(screen.getByRole("button", { name: "create Tool" }))
    expect(screen.queryByText(/Please wait/)).not.toBeInTheDocument()
  })

  test("refused festival search drops the earlier suggestions", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("q=ro")
        ? Response.json([{ id: "f1", name: "Rock am Ring", slug: "rar" }])
        : refused()
    )
    render(
      <ConcertForm mode="edit" concert={{ ...concert, isFestival: true }} />
    )
    const field = screen.getByLabelText(/Festival/, {
      selector: "input[type=text]",
    })
    await userEvent.type(field, "ro")
    expect(await screen.findByText("Rock am Ring")).toBeInTheDocument()
    await userEvent.type(field, "x")
    await waitFor(() => expect(screen.queryByText("Rock am Ring")).toBeNull())
  })

  const createAnswers = (response: () => Response) =>
    fetchMock.mockImplementation(async (url: string) =>
      url.startsWith("/api/bands/validate") ? refused() : response()
    )
  const createTool = () =>
    userEvent.click(screen.getByRole("button", { name: "create Tool" }))

  test("an existing band is selected instead of reported", async () => {
    createAnswers(() =>
      Response.json(
        { error: "exists", band: { id: "b9", name: "TOOL", slug: "tool" } },
        { status: 409 }
      )
    )
    show()
    await createTool()
    expect(await screen.findByText("TOOL")).toBeInTheDocument()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("another creation failure shows a message and keeps the name", async () => {
    createAnswers(() => Response.json({ error: "x" }, { status: 500 }))
    show()
    await createTool()
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not add the band"
    )
    expect(screen.getByRole("status")).toHaveTextContent("Tool")
  })

  test("the band message goes away when the bands change", async () => {
    show()
    await createTool()
    expect(await screen.findByRole("alert")).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "change bands" }))
    expect(screen.queryByRole("alert")).toBeNull()
  })
})
