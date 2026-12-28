// @vitest-environment node
import * as Sentry from "@sentry/nextjs"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { readActiveSession, requireActiveSession } from "@/lib/active-session"
import { getSession } from "@/lib/auth"
import { checkUserBan } from "@/lib/ban"

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({ checkUserBan: vi.fn() }))

const readSession = vi.mocked(getSession)
const readBan = vi.mocked(checkUserBan)
const requestHeaders = new Headers()
const session = { user: { id: "u1", banned: false }, session: {} }

beforeEach(() => {
  vi.resetAllMocks()
  readSession.mockResolvedValue(session as never)
  readBan.mockResolvedValue({ banned: false })
})

describe.each([
  ["readActiveSession", readActiveSession],
  ["requireActiveSession", requireActiveSession],
])("%s", (_name, read) => {
  test("returns the session of a user without an active ban", async () => {
    expect(await read(requestHeaders)).toEqual({ ok: true, session })
    expect(readSession).toHaveBeenCalledWith(requestHeaders)
    expect(readBan).toHaveBeenCalledExactlyOnceWith("u1")
  })

  test("refuses a banned user although the session says otherwise", async () => {
    readBan.mockResolvedValue({ banned: true, reason: "secret reason" })

    const result = await read(requestHeaders)

    if (result.ok) throw new Error("expected a refusal")
    expect(result.response.status).toBe(403)
    expect(await result.response.json()).toEqual({
      error: "Your account has been suspended",
    })
  })

  test("refuses when the impersonating admin is banned", async () => {
    readSession.mockResolvedValue({
      ...session,
      session: { impersonatedBy: "admin1" },
    } as never)
    readBan.mockImplementation(async (id) => ({ banned: id === "admin1" }))

    const result = await read(requestHeaders)

    if (result.ok) throw new Error("expected a refusal")
    expect(result.response.status).toBe(403)
  })

  test("fails when the ban status cannot be read", async () => {
    const failure = new Error("db down")
    readBan.mockRejectedValue(failure)

    const result = await read(requestHeaders)

    if (result.ok) throw new Error("expected a refusal")
    expect(result.response.status).toBe(500)
    expect(await result.response.json()).toEqual({
      error: "Internal server error",
    })
    expect(Sentry.captureException).toHaveBeenCalledWith(failure)
  })
})

describe("without a session", () => {
  beforeEach(() => readSession.mockResolvedValue(null))

  test("requireActiveSession answers 401", async () => {
    const result = await requireActiveSession(requestHeaders)

    if (result.ok) throw new Error("expected a refusal")
    expect(result.response.status).toBe(401)
    expect(await result.response.json()).toEqual({ error: "Unauthorized" })
    expect(readBan).not.toHaveBeenCalled()
  })

  test("readActiveSession lets the caller through", async () => {
    expect(await readActiveSession(requestHeaders)).toEqual({
      ok: true,
      session: null,
    })
    expect(readBan).not.toHaveBeenCalled()
  })
})
