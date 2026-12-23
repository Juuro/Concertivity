import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import BandEditForm from "../BandEditForm"

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal("fetch", fetchMock)
})

const band = { slug: "tool", name: "Tool" }
const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }))

describe("BandEditForm", () => {
  test("sends the edited values and hands back the result", async () => {
    fetchMock.mockResolvedValue(Response.json({ name: "TOOL" }))
    const onSave = vi.fn()
    render(<BandEditForm band={band} onSave={onSave} />)
    await userEvent.type(screen.getByLabelText("Website URL"), "https://a.de")
    await userEvent.type(screen.getByLabelText("Image URL"), "https://b.de")
    await userEvent.clear(screen.getByLabelText("Name"))
    await userEvent.type(screen.getByLabelText("Name"), "TOOL")
    await save()
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      name: "TOOL",
      websiteUrl: "https://a.de",
      imageUrl: "https://b.de",
    })
    expect(onSave).toHaveBeenCalledWith({ name: "TOOL" })
  })

  test.each([
    [() => Response.json({ error: "Taken" }, { status: 409 }), "Taken"],
    [() => Response.json({}, { status: 500 }), "Failed to update band"],
    [() => new Response(null, { status: 429 }), "Please wait about 1 minute"],
  ])("shows why a save failed", async (response, message) => {
    fetchMock.mockResolvedValue(response())
    render(<BandEditForm band={band} />)
    await save()
    expect(await screen.findByText(new RegExp(message))).toBeInTheDocument()
  })

  test("reports a failed request and can be cancelled", async () => {
    fetchMock.mockRejectedValue(new Error("offline"))
    const onCancel = vi.fn()
    render(<BandEditForm band={band} onCancel={onCancel} />)
    await save()
    expect(
      await screen.findByText("An unexpected error occurred")
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    expect(onCancel).toHaveBeenCalledOnce()
  })
})
