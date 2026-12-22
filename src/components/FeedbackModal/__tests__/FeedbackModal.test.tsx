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
