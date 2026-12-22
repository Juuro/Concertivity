import { describe, test, expect, beforeEach, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import { ToastProvider } from "@/components/Toast/Toast"
import FeedbackModal from "../FeedbackModal"

vi.mock("next/navigation", () => ({ usePathname: () => "/concerts" }))
// jsdom has no <dialog>.showModal(); render the content while open.
vi.mock("@/components/Dialog/Dialog", () => ({
  default: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}))

const fetchMock = vi.fn()

function makeRes(data: unknown, status: number) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response
}

async function submitFeedback() {
  const user = userEvent.setup()
  render(
    <ToastProvider>
      <FeedbackModal />
    </ToastProvider>
  )
  await user.click(screen.getByRole("button", { name: "Feedback" }))
  await user.type(
    screen.getByLabelText("Message"),
    "The calendar view loads slowly"
  )
  await user.click(screen.getByRole("button", { name: /send/i }))
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
})

describe("FeedbackModal rate limiting", () => {
  test("shows a friendly wait for the unified 429, never the raw code", async () => {
    fetchMock.mockResolvedValueOnce(
      makeRes({ error: "rate_limited", retryAfterSeconds: 900 }, 429)
    )
    await submitFeedback()

    expect(
      await screen.findByText(
        /you've sent a lot of feedback\. please try again in about 15 minutes/i
      )
    ).toBeInTheDocument()
    expect(screen.queryByText(/rate_limited/)).not.toBeInTheDocument()
  })

  test("shows a plain message when the server cannot tell the caller's address", async () => {
    fetchMock.mockResolvedValueOnce(
      makeRes({ error: "client_address_unavailable" }, 400)
    )
    await submitFeedback()

    expect(
      await screen.findByText(/couldn't send your feedback right now/i)
    ).toBeInTheDocument()
    expect(
      screen.queryByText(/client_address_unavailable/)
    ).not.toBeInTheDocument()
  })

  test("still shows other server errors as they are", async () => {
    fetchMock.mockResolvedValueOnce(
      makeRes({ error: "Could not save feedback. Please try again." }, 500)
    )
    await submitFeedback()

    expect(
      await screen.findByText(/could not save feedback/i)
    ).toBeInTheDocument()
  })
})

describe("FeedbackModal submitting", () => {
  test("thanks the user and closes the dialog after a successful send", async () => {
    fetchMock.mockResolvedValueOnce(makeRes({ ok: true }, 201))
    await submitFeedback()

    expect(
      await screen.findByText(/thank you — your feedback was sent/i)
    ).toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/feedback",
      expect.objectContaining({ method: "POST" })
    )
  })

  test("shows a network error when the request fails", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"))
    await submitFeedback()

    expect(
      await screen.findByText(/network error\. please try again/i)
    ).toBeInTheDocument()
  })

  test("falls back to a generic message when the error body is empty", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("no body")
      },
    } as unknown as Response)
    await submitFeedback()

    expect(
      await screen.findByText(/could not send feedback\./i)
    ).toBeInTheDocument()
  })
})

describe("FeedbackModal form", () => {
  function renderModal() {
    render(
      <ToastProvider>
        <FeedbackModal />
      </ToastProvider>
    )
  }

  test("cancel closes the dialog and clears what was typed", async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByRole("button", { name: "Feedback" }))
    await user.type(screen.getByLabelText("Message"), "A draft that is long")
    await user.click(screen.getByRole("button", { name: /cancel/i }))
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Feedback" }))
    expect(screen.getByLabelText("Message")).toHaveValue("")
  })

  test("sends the chosen category", async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValueOnce(makeRes({ ok: true }, 201))
    renderModal()
    await user.click(screen.getByRole("button", { name: "Feedback" }))
    await user.selectOptions(screen.getByLabelText("Type"), "BUG")
    await user.type(screen.getByLabelText("Message"), "Something is broken")
    await user.click(screen.getByRole("button", { name: /send/i }))

    const sent = JSON.parse(fetchMock.mock.calls[0][1].body as string)
    expect(sent.category).toBe("BUG")
    expect(sent.pagePath).toBe("/concerts")
  })

  test("explains a message that is too short", async () => {
    const user = userEvent.setup()
    renderModal()
    await user.click(screen.getByRole("button", { name: "Feedback" }))
    await user.type(screen.getByLabelText("Message"), "short")
    expect(
      screen.getByText(/at least 10 non-whitespace characters/i)
    ).toBeInTheDocument()
  })
})
