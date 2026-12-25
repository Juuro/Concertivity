import { describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import BandAutocomplete from "../BandAutocomplete"

describe("BandAutocomplete restoredSearch", () => {
  test("puts a refused name back into the field", () => {
    const props = { selectedBands: [], onBandsChange: vi.fn() }
    const view = render(<BandAutocomplete {...props} />)
    view.rerender(
      <BandAutocomplete {...props} restoredSearch={{ name: "Tool" }} />
    )
    expect(screen.getByRole("combobox")).toHaveValue("Tool")
  })

  test("does not overwrite what was typed since", async () => {
    const props = { selectedBands: [], onBandsChange: vi.fn() }
    const view = render(<BandAutocomplete {...props} />)
    await userEvent.type(screen.getByRole("combobox"), "K")
    view.rerender(
      <BandAutocomplete {...props} restoredSearch={{ name: "Tool" }} />
    )
    expect(screen.getByRole("combobox")).toHaveValue("K")
  })

  test("offers to add the name, silently, when search is refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: "rate_limited", retryAfterSeconds: 60 },
          { status: 429 }
        )
      )
    )
    const onCreateBand = vi.fn(async () => {})
    render(
      <BandAutocomplete
        selectedBands={[]}
        onBandsChange={vi.fn()}
        onCreateBand={onCreateBand}
      />
    )
    await userEvent.type(screen.getByRole("combobox"), "Tool")
    await userEvent.click(
      await screen.findByRole("button", { name: 'Create "Tool"' })
    )
    expect(onCreateBand).toHaveBeenCalledWith("Tool")
    expect(screen.queryByText(/No bands found|Please wait/)).toBeNull()
  })
})
