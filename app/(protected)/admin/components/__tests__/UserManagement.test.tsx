import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import UserManagement from "../UserManagement"

const showToast = vi.hoisted(() => vi.fn())
vi.mock("@/components/Toast/Toast", () => ({ useToast: () => ({ showToast }) }))

const fetchMock = vi.fn()
const user = {
  id: "u2",
  name: "Ann",
  email: "ann@example.com",
  role: "user",
  banned: false,
  emailVerified: true,
  accountStatus: "active",
  authProviderLabel: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  concertCount: 0,
}

/** Bans Ann in the admin screen; the API gives the answer. */
async function banAnn(body: unknown, status = 200) {
  fetchMock.mockImplementation(async (url: string) =>
    url.endsWith("/ban")
      ? Response.json(body, { status })
      : Response.json({ users: [user], unbannedCount: 0 })
  )
  render(<UserManagement />)
  await userEvent.click(await screen.findByRole("button", { name: "Ban Ann" }))
  await userEvent.click(await screen.findByRole("button", { name: "Ban User" }))
  await waitFor(() => expect(showToast).toHaveBeenCalled())
}

beforeEach(() => {
  fetchMock.mockReset()
  showToast.mockReset()
  vi.stubGlobal("fetch", fetchMock)
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const success = { message: "Banned user: Ann", type: "success" }

describe("banning a user", () => {
  test("asks to cancel by hand when Paddle failed", async () => {
    await banAnn({ success: true, subscriptionCancellation: "failed" })

    expect(showToast.mock.calls).toEqual([
      [success],
      [
        {
          message:
            "Cancel the subscription for Ann in Paddle. It couldn't be cancelled automatically.",
          type: "error",
          duration: 0,
        },
      ],
    ])
  })

  test.each(["scheduled", "not_needed"])(
    "only confirms the ban for %s",
    async (subscriptionCancellation) => {
      await banAnn({ success: true, subscriptionCancellation })
      expect(showToast.mock.calls).toEqual([[success]])
    }
  )

  test("shows why a ban was refused", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await banAnn({ error: "User is already banned" }, 400)
    expect(showToast.mock.calls).toEqual([
      [{ message: "User is already banned", type: "error" }],
    ])
  })
})

/** Lists the given users; any other request gets the answer. */
async function show(users: object[], body: unknown = {}, status = 200) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/cleanup-expired-bans")) {
      return Response.json({ unbannedCount: 1 })
    }
    return init?.method
      ? Response.json(body, { status })
      : Response.json({ users, counts: { all: users.length } })
  })
  render(<UserManagement />)
  await screen.findByLabelText("Filter:")
}
const click = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }))
const requests = (method: string) =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === method)

describe("ban dialog", () => {
  test("sends the reason and the expiry with a time zone", async () => {
    await show([user])
    await click("Ban Ann")
    await userEvent.type(screen.getByLabelText("Reason (optional):"), "spam")
    fireEvent.change(screen.getByLabelText("Expires (optional):"), {
      target: { value: "2099-01-01T10:00" },
    })
    await click("Ban User")

    await waitFor(() => expect(showToast).toHaveBeenCalled())
    const [, init] = fetchMock.mock.calls.find(([url]) => url.endsWith("/ban"))!
    expect(JSON.parse(init.body)).toEqual({
      reason: "spam",
      expiresAt: new Date("2099-01-01T10:00").toISOString(),
    })
  })

  test("bans nobody when cancelled", async () => {
    await show([user])
    await click("Ban Ann")
    await click("Cancel")
    expect(fetchMock.mock.calls.some(([url]) => url.endsWith("/ban"))).toBe(
      false
    )
  })
})

describe("lifting a ban", () => {
  const banned = {
    ...user,
    banned: true,
    banReason: "spam",
    banExpires: "2099-01-01T10:00:00.000Z",
    accountStatus: "banned",
  }

  test("shows the ban and lifts it after confirming", async () => {
    vi.stubGlobal("confirm", () => true)
    await show([banned])
    expect(screen.getByText("Reason: spam")).toBeVisible()
    expect(screen.getByText(/^Expires: /)).toBeVisible()

    await click("Unban Ann")

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        message: "Unbanned user: Ann",
        type: "success",
      })
    )
    expect(requests("DELETE")[0][0]).toBe("/api/admin/users/u2/ban")
  })

  test("does nothing without confirmation", async () => {
    vi.stubGlobal("confirm", () => false)
    await show([{ ...banned, banReason: null, banExpires: null }])
    expect(screen.getByText("Permanent ban")).toBeVisible()
    await click("Unban Ann")
    expect(requests("DELETE")).toHaveLength(0)
  })

  test("shows why it failed", async () => {
    vi.stubGlobal("confirm", () => true)
    vi.spyOn(console, "error").mockImplementation(() => {})
    await show([banned], { error: "User is not banned" }, 400)
    await click("Unban Ann")
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        message: "User is not banned",
        type: "error",
      })
    )
  })
})

describe("resending a verification email", () => {
  // Without a name the email address is shown instead.
  const unverified = {
    ...user,
    name: null,
    username: "ann",
    role: "admin",
    accountStatus: "unverified",
    authProviderLabel: "email",
  }
  const button = "Resend verification email to ann@example.com"

  test.each([
    [200, {}, "Verification email sent to ann@example.com", "success"],
    [500, { error: "Mail is down" }, "Mail is down", "error"],
    [500, {}, "Failed to resend verification email", "error"],
  ])("reports %i %o", async (status, body, message, type) => {
    vi.stubGlobal("confirm", () => true)
    vi.spyOn(console, "error").mockImplementation(() => {})
    await show([unverified], body, status)
    await click(button)
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({ message, type })
    )
  })

  test("does nothing without confirmation", async () => {
    vi.stubGlobal("confirm", () => false)
    await show([unverified])
    await click(button)
    expect(
      fetchMock.mock.calls.some(([url]) => url.includes("resend-verification"))
    ).toBe(false)
  })
})

describe("user list", () => {
  test("filters and says when nobody matches", async () => {
    await show([])
    await userEvent.selectOptions(screen.getByLabelText("Filter:"), "banned")
    expect(await screen.findByText("No banned users")).toBeVisible()
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/users?filter=banned")
  })

  test("shows until when a password reset is open", async () => {
    await show([
      {
        ...user,
        accountStatus: "reset_pending",
        passwordResetExpiresAt: "2099-01-01T10:00:00.000Z",
      },
    ])
    expect(screen.getByText(/^Reset link expires:/)).toBeVisible()
  })

  test("reports a list that cannot be loaded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }))
    render(<UserManagement />)
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        message: "Failed to fetch users",
        type: "error",
      })
    )
  })
})
