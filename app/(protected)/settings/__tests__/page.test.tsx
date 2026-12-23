import { beforeEach, describe, expect, test, vi } from "vitest"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import SettingsPage from "../page"

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  toast: vi.fn(),
  session: vi.fn(),
  persist: vi.fn(),
  apply: vi.fn(),
  replay: vi.fn(),
}))

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))
vi.mock("@/lib/auth-client", () => ({ useTypedSession: mocks.session }))
vi.mock("@/lib/posthog-consent", () => ({
  getPostHogConsentState: () => "denied",
  setPostHogConsentState: mocks.persist,
}))
vi.mock("@/lib/posthog-client", () => ({
  applyPostHogConsentState: mocks.apply,
}))
vi.mock("@/lib/posthog-env", () => ({
  isPostHogSessionReplayEnabled: mocks.replay,
}))
vi.mock("@/components/Toast/Toast", () => ({
  useToast: () => ({ showToast: mocks.toast }),
}))
vi.mock("@/components/subscription/SubscriptionSection", () => ({
  SubscriptionSection: () => null,
}))

const fetchMock = vi.fn()
const session = {
  data: {
    user: {
      email: "a@b.de",
      name: "A",
      username: "me",
      isPublic: false,
      currency: "EUR",
    },
  },
  isPending: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.session.mockReturnValue(session)
  mocks.persist.mockReturnValue(true)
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
const toasted = (message: string | RegExp) =>
  waitFor(() =>
    expect(mocks.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringMatching(message),
      })
    )
  )
const failures = [
  [() => Response.json({ error: "Nope" }, { status: 400 }), "Nope"],
  [() => new Response(null, { status: 429 }), "Please wait"],
] as const

describe("SettingsPage", () => {
  test("waits for the session", () => {
    mocks.session.mockReturnValue({ data: null, isPending: true })
    render(<SettingsPage />)
    expect(screen.getByText("Loading...")).toBeInTheDocument()
  })

  test("saves the edited profile", async () => {
    fetchMock.mockResolvedValue(Response.json({}))
    render(<SettingsPage />)
    await userEvent.type(screen.getByLabelText("Username"), "2")
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "SEK")
    await userEvent.click(screen.getByLabelText("Make my profile public"))
    await userEvent.click(screen.getByLabelText(/Hide location data/))
    await userEvent.click(screen.getByLabelText(/Hide money spent/))
    await userEvent.click(screen.getByLabelText(/account identifier/))
    await click("Save Changes")
    await toasted("Settings saved")
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      username: "me2",
      isPublic: true,
      currency: "SEK",
      hideLocationPublic: false,
      hideCostPublic: false,
      includeUserIdInErrorReports: false,
    })
    expect(mocks.refresh).toHaveBeenCalled()
  })

  test.each(failures)("shows why saving failed", async (response, message) => {
    fetchMock.mockResolvedValue(response())
    render(<SettingsPage />)
    await click("Save Changes")
    await toasted(message)
  })

  test.each(failures)(
    "shows why deleting failed",
    async (response, message) => {
      fetchMock.mockResolvedValue(response())
      render(<SettingsPage />)
      await click("Delete my account")
      await click("Yes, delete my account")
      await toasted(message)
      expect(mocks.push).not.toHaveBeenCalled()
    }
  )

  test("leaves for the start page once the account is gone", async () => {
    fetchMock.mockResolvedValue(Response.json({}))
    render(<SettingsPage />)
    await click("Delete my account")
    await click("Yes, delete my account")
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/"))
  })

  test("downloads an export", async () => {
    URL.createObjectURL = vi.fn(() => "blob:x")
    URL.revokeObjectURL = vi.fn()
    const download = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {})
    fetchMock.mockImplementation(async () => new Response("{}"))
    render(<SettingsPage />)
    await click("Download data as JSON")
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    await click("Download data as CSV")
    await waitFor(() => expect(download).toHaveBeenCalledTimes(2))
    download.mockRestore()
  })

  test("offers the export from the delete dialog", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }))
    render(<SettingsPage />)
    await click("Delete my account")
    await click("downloading your data")
    await toasted("Failed to export data")
    await click("Delete my account")
    await click("Cancel")
  })

  test.each(["Save Changes", "Download data as CSV", "Yes, delete my account"])(
    "reports a failed request from %s",
    async (name) => {
      fetchMock.mockRejectedValue(new Error("offline"))
      render(<SettingsPage />)
      if (name.startsWith("Yes")) await click("Delete my account")
      await click(name)
      await toasted("unexpected error")
    }
  )

  test("copies the public profile URL", async () => {
    const user = userEvent.setup()
    render(<SettingsPage />)
    await user.click(screen.getByRole("button", { name: "Copy" }))
    expect(await screen.findByText("Copied!")).toBeInTheDocument()
  })

  test("asks for a username before there is a URL", () => {
    mocks.session.mockReturnValue({ data: { user: {} }, isPending: false })
    render(<SettingsPage />)
    expect(screen.getByText(/Set a username above/)).toBeInTheDocument()
  })

  test("stores and applies analytics consent", async () => {
    mocks.replay.mockReturnValue(true)
    render(<SettingsPage />)
    const box = screen.getByLabelText("Allow analytics and session replay")
    await userEvent.click(box)
    expect(mocks.persist).toHaveBeenCalledWith("granted")
    expect(mocks.apply).toHaveBeenCalledWith(true)
    await userEvent.click(box)
    expect(mocks.persist).toHaveBeenLastCalledWith("denied")
  })

  test("keeps consent off when it cannot be stored or applied", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.persist.mockReturnValueOnce(false)
    render(<SettingsPage />)
    const box = screen.getByLabelText("Allow analytics")
    await userEvent.click(box)
    expect(box).not.toBeChecked()
    mocks.apply.mockRejectedValue(new Error("blocked"))
    await userEvent.click(box)
    expect(box).not.toBeChecked()
    expect(mocks.persist).toHaveBeenLastCalledWith("denied")
  })
})
