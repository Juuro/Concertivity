// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { GET } from "./route"

const mocks = vi.hoisted(() => ({ session: vi.fn(), count: vi.fn() }))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: mocks.session }))
vi.mock("@/lib/prisma", () => {
  const model = (name: string) => ({
    count: (args?: unknown) => mocks.count(name, args),
  })
  return {
    prisma: {
      user: model("user"),
      concert: model("concert"),
      band: model("band"),
      festival: model("festival"),
    },
  }
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  mocks.session.mockResolvedValue({ user: { id: "a1", role: "admin" } })
  mocks.count.mockResolvedValue(1)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("admin statistics", () => {
  test.each([
    [401, null],
    [403, { user: { id: "u1", role: "user" } }],
  ])("answers %i without counting anything", async (status, session) => {
    mocks.session.mockResolvedValue(session)
    expect((await GET()).status).toBe(status)
    expect(mocks.count).not.toHaveBeenCalled()
  })

  test.each([
    ["Wednesday", "2026-07-15T13:00:00Z"],
    ["Sunday", "2026-07-19T13:00:00Z"],
  ])("on a %s, the week starts on Monday", async (_day, now) => {
    vi.setSystemTime(new Date(now))
    expect((await GET()).status).toBe(200)
    const since = mocks.count.mock.calls
      .map(([, args]) => args?.where?.createdAt?.gte?.toISOString())
      .filter(Boolean)
    expect(since).toEqual([
      `${now.slice(0, 10)}T00:00:00.000Z`,
      "2026-07-13T00:00:00.000Z",
      "2026-07-01T00:00:00.000Z",
      "2026-01-01T00:00:00.000Z",
    ])
  })

  test("answers 500 without details when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.count.mockRejectedValue(new Error("secret"))
    const response = await GET()
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain("secret")
  })
})
