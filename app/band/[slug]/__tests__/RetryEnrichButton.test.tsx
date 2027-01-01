import { describe, expect, test, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { ToastProvider } from "@/components/Toast/Toast"
import RetryEnrichButton from "../RetryEnrichButton"

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}))

describe("RetryEnrichButton", () => {
  test("sends one POST", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    render(
      <ToastProvider>
        <RetryEnrichButton slug="tool" />
      </ToastProvider>
    )
    await userEvent.click(screen.getByRole("button"))
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      "/api/bands/tool/enrich",
      { method: "POST" }
    )
  })

  test("shows the wait when refused", async () => {
    refresh.mockClear()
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
    expect(refresh).not.toHaveBeenCalled()
  })

  test.each([200, 500])("reloads the page after a %i", async (status) => {
    refresh.mockClear()
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status }))
    )
    render(
      <ToastProvider>
        <RetryEnrichButton slug="tool" />
      </ToastProvider>
    )
    await userEvent.click(screen.getByRole("button"))
    expect(refresh).toHaveBeenCalledOnce()
  })
})
