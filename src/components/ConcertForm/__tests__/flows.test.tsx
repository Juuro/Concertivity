import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import ConcertForm from "../ConcertForm"

const { push, back } = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, back, refresh: vi.fn() }),
}))
vi.mock("@/components/VenueAutocomplete/VenueAutocomplete", () => ({
  default: ({
    onSelect,
    onClear,
  }: {
    onSelect: (venue: unknown) => void
    onClear: () => void
  }) => (
    <>
      <button
        type="button"
        onClick={() => onSelect({ name: "Arena", lat: 52.5, lon: 13.4 })}
      >
        pick venue
      </button>
      <button type="button" onClick={onClear}>
        clear venue
      </button>
    </>
  ),
}))
vi.mock("@/components/BandAutocomplete", () => ({
  default: ({
    onCreateBand,
    onBandsChange,
    onEditBand,
    selectedBands,
  }: {
    onCreateBand: (name: string) => Promise<void>
    onBandsChange: (bands: unknown[]) => void
    onEditBand: (slug: string) => void
    selectedBands: { bandId: string; name: string }[]
  }) => (
    <>
      <ul aria-label="bands">
        {selectedBands.map((band) => (
          <li key={band.bandId}>{band.name}</li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() =>
          onBandsChange([
            { bandId: "b1", name: "Korn", slug: "korn", isHeadliner: true },
          ])
        }
      >
        pick band
      </button>
      <button type="button" onClick={() => onCreateBand("Tol")}>
        create Tol
      </button>
      <button type="button" onClick={() => onCreateBand(" ")}>
        create blank
      </button>
      <button type="button" onClick={() => onEditBand("korn")}>
        edit Korn
      </button>
    </>
  ),
}))
vi.mock("@/components/BandEditForm/BandEditForm", () => ({
  default: ({
    onSave,
    onCancel,
  }: {
    onSave: (band: { name: string }) => void
    onCancel: () => void
  }) => (
    <>
      <button type="button" onClick={() => onSave({ name: "KoRn" })}>
        save band
      </button>
      <button type="button" onClick={onCancel}>
        cancel band
      </button>
    </>
  ),
}))

const fetchMock = vi.fn()
type Answer = (url: string, init?: RequestInit) => Response | Promise<Response>
const answer = (fn: Answer) =>
  fetchMock.mockImplementation(async (u, i) => fn(u, i))
const posted = () =>
  fetchMock.mock.calls.find(([, init]) => init?.method)?.[1].body as string

beforeEach(() => {
  fetchMock.mockReset()
  push.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement
  ) {
    this.open = true
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false
  })
})

const click = (name: string | RegExp) =>
  userEvent.click(screen.getByRole("button", { name }))

// The form has a Cancel button of its own.
const cancelDialog = () =>
  userEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" })
  )

async function fillRequired() {
  await userEvent.type(screen.getByLabelText("Date *"), "2025-06-14")
  await click("pick venue")
  await click("pick band")
}

async function nameFestival(name: string) {
  await userEvent.click(screen.getByLabelText("This was a festival"))
  await userEvent.type(screen.getByLabelText("Festival name"), name)
}

const validation = (body: unknown) => (url: string) =>
  url.includes("/validate")
    ? Response.json(body)
    : url.includes("/search")
      ? Response.json([])
      : Response.json({ id: "n1", name: "Tool", slug: "tool" })

describe("ConcertForm saving", () => {
  test("creates the concert and leaves", async () => {
    answer(() => Response.json({}))
    render(<ConcertForm mode="create" />)
    await fillRequired()
    await click("Add Concert")
    expect(push).toHaveBeenCalledWith("/")
    expect(JSON.parse(posted())).toMatchObject({
      date: "2025-06-14",
      venue: "Arena",
      cost: null,
      bandIds: [{ bandId: "b1", isHeadliner: true }],
    })
  })

  test.each([[{ editPath: "/concerts/edit/c9" }], [{ concertId: "c9" }]])(
    "links to the concert that already exists (%j)",
    async (body) => {
      answer(() => Response.json(body, { status: 409 }))
      render(<ConcertForm mode="create" />)
      await fillRequired()
      await click("Add Concert")
      expect(
        await screen.findByRole("link", { name: "Edit concert" })
      ).toHaveAttribute("href", "/concerts/edit/c9")
    }
  )

  test.each([
    [() => Response.json({ error: "Bad date" }, { status: 400 }), "Bad date"],
    [() => new Response(null, { status: 500 }), "Failed to save concert"],
    [
      () => {
        throw new Error("offline")
      },
      "An unexpected error occurred",
    ],
  ])("shows why saving failed", async (response, message) => {
    answer(response)
    render(<ConcertForm mode="create" />)
    await fillRequired()
    await click("Add Concert")
    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  test("clearing the venue blocks saving, cancel goes back", async () => {
    render(<ConcertForm mode="create" />)
    await fillRequired()
    await click("clear venue")
    expect(screen.getByRole("button", { name: "Add Concert" })).toBeDisabled()
    await click("Cancel")
    expect(back).toHaveBeenCalled()
  })

  test("deletes after confirmation only", async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal("confirm", confirm)
    answer(() => Response.json({}))
    render(
      <ConcertForm
        mode="edit"
        concert={{
          id: "c1",
          date: "2025-06-14",
          latitude: 1,
          longitude: 2,
          venue: "Arena",
          isFestival: false,
          bands: [],
        }}
      />
    )
    await click("Delete")
    expect(fetchMock).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await click("Delete")
    expect(push).toHaveBeenCalledWith("/")
    answer(() => {
      throw new Error("offline")
    })
    await click("Delete")
    expect(
      await screen.findByText("An unexpected error occurred")
    ).toBeInTheDocument()
  })
})

describe("ConcertForm festival names", () => {
  const save = async (body: unknown) => {
    answer(validation(body))
    render(<ConcertForm mode="create" />)
    await fillRequired()
    await nameFestival("Waken")
    await click("Add Concert")
  }
  const sentName = () => JSON.parse(posted()).festivalName

  test("saves a known name at once", async () => {
    await save({ found: true, name: "Waken" })
    expect(sentName()).toBe("Waken")
  })

  test.each([
    ["Use", "Wacken"],
    ["Create as", "Waken"],
  ])("offers a correction: %s", async (choice, name) => {
    await save({ found: true, correctedName: "Wacken" })
    await click(new RegExp(`^${choice}`))
    expect(sentName()).toBe(name)
  })

  test("asks before creating an unknown name", async () => {
    await save({ found: false })
    await click("Create anyway")
    expect(sentName()).toBe("Waken")
  })

  test("cancelling saves nothing", async () => {
    await save({ found: false })
    await cancelDialog()
    expect(push).not.toHaveBeenCalled()
  })

  test.each([
    [() => new Response(null, { status: 500 })],
    [
      () => {
        throw new Error("offline")
      },
    ],
  ])("saves when the check itself fails", async (check) => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    answer((url) =>
      url.includes("/validate")
        ? check()
        : url.includes("/search")
          ? Response.json([])
          : Response.json({})
    )
    render(<ConcertForm mode="create" />)
    await fillRequired()
    await nameFestival("Waken")
    await click("Add Concert")
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"))
  })

  test("picks a suggestion by keyboard and clears it", async () => {
    answer(() =>
      Response.json([
        { id: "f1", name: "Rock am Ring", slug: "rar" },
        { id: "f2", name: "Rock im Park", slug: "rip" },
      ])
    )
    render(<ConcertForm mode="create" />)
    await nameFestival("Rock")
    await screen.findByText("Rock am Ring")
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}")
    await click("Clear festival Rock am Ring")
    await userEvent.type(screen.getByLabelText("Festival name"), "Rock")
    await screen.findByText("Rock im Park")
    await userEvent.keyboard("{ArrowDown}{ArrowDown} ")
    expect(
      screen.getByRole("button", { name: "Clear festival Rock im Park" })
    ).toBeInTheDocument()
  })

  test("closes suggestions with Escape, Tab and a click picks one", async () => {
    answer(() => Response.json([{ id: "f1", name: "Hurricane", slug: "h" }]))
    render(<ConcertForm mode="create" />)
    await nameFestival("Hu")
    await screen.findByText("Hurricane")
    await userEvent.keyboard("{Escape}{Escape}")
    expect(screen.getByLabelText("Festival name")).toHaveValue("")
    await userEvent.type(screen.getByLabelText("Festival name"), "Hu")
    await screen.findByText("Hurricane")
    await userEvent.keyboard("{Tab}")
    expect(screen.queryByRole("option")).toBeNull()
    await userEvent.type(screen.getByLabelText("Festival name"), "r")
    await userEvent.hover(await screen.findByRole("option"))
    await click("Hurricane")
    await userEvent.click(screen.getByLabelText("This was a festival"))
    expect(screen.queryByText("Hurricane")).toBeNull()
  })
})

describe("ConcertForm new bands", () => {
  const create = async (body: unknown) => {
    answer(validation(body))
    render(<ConcertForm mode="create" />)
    await click("create Tol")
  }
  const sentName = () => JSON.parse(posted()).name
  const added = () => screen.findByText("Tool")

  test("ignores a blank name", async () => {
    render(<ConcertForm mode="create" />)
    await click("create blank")
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("adds a known band at once", async () => {
    await create({ found: true, name: "Tol" })
    expect(await added()).toBeInTheDocument()
  })

  test.each([
    ["Use", "Tool"],
    ["Create as", "Tol"],
  ])("offers a correction: %s", async (choice, name) => {
    await create({ found: true, correctedName: "Tool" })
    await click(new RegExp(`^${choice}`))
    expect(sentName()).toBe(name)
  })

  test("asks before creating an unknown band", async () => {
    await create({ found: false })
    await click("Create anyway")
    expect(await added()).toBeInTheDocument()
  })

  test("cancelling creates nothing", async () => {
    await create({ found: false })
    await cancelDialog()
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  test("creates when the check itself fails, and reports offline", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    answer(() => {
      throw new Error("offline")
    })
    render(<ConcertForm mode="create" />)
    await click("create Tol")
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not add the band"
    )
  })

  test("says what conflicts when no band comes back", async () => {
    answer((url) =>
      url.includes("/validate")
        ? Response.json({ found: true, name: "Tol" })
        : Response.json(
            { error: "A band with this name/slug already exists", band: null },
            { status: 409 }
          )
    )
    render(<ConcertForm mode="create" />)
    await click("create Tol")
    expect(await screen.findByRole("alert")).toHaveTextContent("already exists")
  })

  test("lets an admin edit a picked band", async () => {
    render(<ConcertForm mode="create" isAdmin />)
    await click("pick band")
    await click("edit Korn")
    await click("cancel band")
    await click("edit Korn")
    await click("save band")
    expect(screen.getByText("KoRn")).toBeInTheDocument()
  })
})
