// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { POST } from "./route"

const db = vi.hoisted(() => ({
  band: { findUnique: vi.fn() },
  adminActivity: { create: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))
vi.mock("@/lib/bands", () => ({ enrichBandData: vi.fn() }))
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}))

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
const enrich = (body?: unknown, id = "b1") =>
  POST(request("/api/admin/bands/b1/enrich", "POST", body), context(id))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
  db.band.findUnique.mockResolvedValue({ id: "b1", name: "Tool" })
})

describe("POST /api/admin/bands/[id]/enrich input", () => {
  test.each([
    ["unreadable body", "{"],
    ["a non-boolean option", { imageOnly: "true" }],
  ])("refuses %s", async (_label, body) => {
    expect((await enrich(body)).status).toBe(400)
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  test.each([undefined, {}, { imageOnly: true }])(
    "accepts %o",
    async (body) => {
      expect((await enrich(body)).status).toBe(200)
    }
  )

  test("answers like an unknown band for an over-long id", async () => {
    expect((await enrich({}, longId)).status).toBe(404)
    expect(db.band.findUnique).not.toHaveBeenCalled()
  })
})
