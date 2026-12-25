import { beforeEach, describe, expect, test, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import Dialog from "../Dialog"

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = vi.fn(function (
    this: HTMLDialogElement
  ) {
    this.open = true
  })
  HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
    this.open = false
    this.dispatchEvent(new Event("close"))
  })
})

const dialog = (open: boolean, onClose = vi.fn()) => (
  <Dialog open={open} onClose={onClose} title="Title">
    <p>Body</p>
  </Dialog>
)

describe("Dialog", () => {
  test("opens and closes with the open prop", () => {
    const onClose = vi.fn()
    const { rerender } = render(dialog(true, onClose))
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Title")
    rerender(dialog(false, onClose))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(onClose).toHaveBeenCalledOnce()
  })

  test("closes from the button and the backdrop, not the content", async () => {
    const onClose = vi.fn()
    render(dialog(true, onClose))
    await userEvent.click(screen.getByText("Body"))
    expect(onClose).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole("button", { name: "Close" }))
    fireEvent.click(screen.getByRole("dialog"))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
