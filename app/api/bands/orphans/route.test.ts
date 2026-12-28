// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { DELETE } from "./route"

const db = vi.hoisted(() => ({
  band: { findMany: vi.fn(), count: vi.fn(), deleteMany: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))

const admin = { user: { id: "admin1", role: "admin" } }
const user = { user: { id: "u2", role: "user" } }

const request = (path: string, method: string, body?: unknown) =>
  new NextRequest(`http://localhost${path}`, {
    method,
    body:
      body === undefined || typeof body === "string"
        ? (body as string | undefined)
        : JSON.stringify(body),
  })
const context = (id: string) => ({ params: Promise.resolve({ id }) })
const longId = "a".repeat(65)
const remove = (query: string) =>
  DELETE(request(`/api/bands/orphans${query}`, "DELETE"))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
  db.band.findMany.mockResolvedValue([])
  db.band.deleteMany.mockResolvedValue({ count: 0 })
})

describe("DELETE /api/bands/orphans input", () => {
  test.each(["TRUE", "1", "yes", ""])(
    "refuses dryRun=%s and deletes nothing",
    async (value) => {
      expect((await remove(`?dryRun=${value}`)).status).toBe(400)
      expect(db.band.deleteMany).not.toHaveBeenCalled()
    }
  )

  test("only counts on a trial run", async () => {
    expect((await remove("?dryRun=true")).status).toBe(200)
    expect(db.band.deleteMany).not.toHaveBeenCalled()
  })

  test("deletes without the option, as before", async () => {
    expect((await remove("")).status).toBe(200)
    expect(db.band.deleteMany).toHaveBeenCalledOnce()
  })
})
