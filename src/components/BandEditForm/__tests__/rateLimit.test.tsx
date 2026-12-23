import { describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import BandEditForm from "../BandEditForm"

describe("BandEditForm when refused", () => {
  test("shows the wait and keeps the typed name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: "rate_limited", retryAfterSeconds: 60 },
          { status: 429 }
        )
      )
    )
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(
      <BandEditForm
        band={{ slug: "tool", name: "Tool" }}
        onSave={onSave}
        onCancel={vi.fn()}
      />
    )
    await user.type(screen.getByLabelText("Name"), " Live")
    await user.click(screen.getByRole("button", { name: "Save" }))

    expect(
      await screen.findByText(/Please wait about 1 minute/)
    ).toBeInTheDocument()
    expect(screen.queryByText(/rate_limited/)).not.toBeInTheDocument()
    expect(screen.getByLabelText("Name")).toHaveValue("Tool Live")
    expect(onSave).not.toHaveBeenCalled()
  })
})
