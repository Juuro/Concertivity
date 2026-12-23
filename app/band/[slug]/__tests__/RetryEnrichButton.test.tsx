import { describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ToastProvider } from "@/components/Toast/Toast"
import RetryEnrichButton from "../RetryEnrichButton"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

describe("RetryEnrichButton", () => {
  test("shows the wait when refused", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: "rate_limited", retryAfterSeconds: 60 },
          { status: 429 }
        )
      )
    )
    render(
      <ToastProvider>
        <RetryEnrichButton slug="tool" />
      </ToastProvider>
    )
    await userEvent.click(screen.getByRole("button"))
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Please wait about 1 minute"
    )
  })
})
