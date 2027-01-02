import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ReactNode } from "react"
import SettingsPage from "./page"

const { showToast, session } = vi.hoisted(() => ({
  showToast: vi.fn(),
  session: { data: { user: { username: "fan" } }, isPending: false },
}))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock("@/lib/auth-client", () => ({ useTypedSession: () => session }))
vi.mock("@/lib/posthog-consent", () => ({
  getPostHogConsentState: () => "denied",
  setPostHogConsentState: vi.fn(),
}))
vi.mock("@/lib/posthog-client", () => ({
  applyPostHogConsentState: vi.fn(),
}))
vi.mock("@/lib/posthog-env", () => ({
  isPostHogSessionReplayEnabled: () => false,
}))
vi.mock("@/components/Toast/Toast", () => ({
  useToast: () => ({ showToast }),
}))
vi.mock("@/components/subscription/SubscriptionSection", () => ({
  SubscriptionSection: () => null,
}))
// jsdom has no <dialog>.showModal(); render the content while open.
vi.mock("@/components/Dialog/Dialog", () => ({
  default: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}))

const REFUSED = {
  type: "error",
  message: "Too many requests. Please wait about 1 minute and try again.",
}

beforeEach(() => {
  showToast.mockReset()
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json(
        { error: "rate_limited", retryAfterSeconds: 60 },
        { status: 429 }
      )
    )
  )
})

describe("settings when refused", () => {
  test("save shows the wait and keeps the typed username", async () => {
    render(<SettingsPage />)
    const username = screen.getByLabelText("Username")
    await userEvent.type(username, "x")
    await userEvent.click(screen.getByRole("button", { name: "Save Changes" }))
    expect(showToast).toHaveBeenCalledWith(REFUSED)
    expect(username).toHaveValue("fanx")
  })

  test("export shows the wait", async () => {
    render(<SettingsPage />)
    await userEvent.click(
      screen.getByRole("button", { name: "Download data as JSON" })
    )
    expect(showToast).toHaveBeenCalledWith(REFUSED)
  })

  test("account deletion shows the wait", async () => {
    render(<SettingsPage />)
    await userEvent.click(
      screen.getByRole("button", { name: "Delete my account" })
    )
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, delete my account" })
    )
    expect(showToast).toHaveBeenCalledWith(REFUSED)
  })
})

test("says which concerts are deleted with the account", async () => {
  render(<SettingsPage />)
  const entry = "Concerts that only you have added"
  expect(screen.getByText(entry)).toBeInTheDocument()
  expect(
    screen.getByText(
      "Concerts that other people have added too will stay. So will bands and festivals."
    )
  ).toBeInTheDocument()
  expect(
    screen.queryByText(/will remain in the database/)
  ).not.toBeInTheDocument()

  await userEvent.click(
    screen.getByRole("button", { name: "Delete my account" })
  )
  expect(
    within(screen.getByRole("dialog")).getByText(entry)
  ).toBeInTheDocument()
})
