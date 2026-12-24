// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { DELETE, POST } from "./route"

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), update: vi.fn() },
  adminActivity: { create: vi.fn() },
  $transaction: vi.fn(),
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/auth", () => ({ auth: {}, getSession: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: db }))

const admin = { user: { id: "admin1", role: "admin" } }
const context = (id = "u2") => ({ params: Promise.resolve({ id }) })
const ban = (body?: unknown, id?: string) =>
  POST(
    new NextRequest("http://localhost/api/admin/users/u2/ban", {
      method: "POST",
      body:
        body === undefined || typeof body === "string"
          ? (body as string | undefined)
          : JSON.stringify(body),
    }),
    context(id)
  )
const banData = () => db.user.update.mock.calls[0][0].data

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue(admin as never)
  db.user.findUnique.mockResolvedValue({ id: "u2", banned: false })
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) =>
    run(db)
  )
})

describe("POST /api/admin/users/[id]/ban input", () => {
  test.each([
    ["unreadable body", "{"],
    ["non-text reason", { reason: 5 }],
    ["empty expiry", { expiresAt: "" }],
    ["impossible date", { expiresAt: "2099-02-31T10:00" }],
    ["past expiry", { expiresAt: "2000-01-01T10:00:00Z" }],
    ["numeric expiry", { expiresAt: 4102444800000 }],
  ])("refuses %s and bans nobody", async (_label, body) => {
    expect((await ban(body)).status).toBe(400)
    expect(db.user.update).not.toHaveBeenCalled()
    expect(db.adminActivity.create).not.toHaveBeenCalled()
  })

  test.each([undefined, {}, { expiresAt: null, reason: null }])(
    "bans permanently for %o",
    async (body) => {
      expect((await ban(body)).status).toBe(200)
      expect(banData()).toEqual({
        banned: true,
        banReason: null,
        banExpires: null,
      })
    }
  )

  test.each([
    "2099-01-01T10:00",
    "2099-01-01T10:00:00.000Z",
    "2099-01-01T10:00:00+01:00",
  ])("accepts the expiry %s", async (expiresAt) => {
    expect((await ban({ expiresAt })).status).toBe(200)
    expect(banData().banExpires).toEqual(new Date(expiresAt))
  })

  test("shortens a long reason", async () => {
    await ban({ reason: "a".repeat(600) })
    expect(banData().banReason).toHaveLength(500)
  })

  test("answers like an unknown user for an over-long id", async () => {
    const id = "a".repeat(65)
    expect((await ban({}, id)).status).toBe(404)
    const unban = await DELETE(
      new NextRequest("http://localhost/x", { method: "DELETE" }),
      context(id)
    )
    expect(unban.status).toBe(404)
    expect(db.user.findUnique).not.toHaveBeenCalled()
  })

  test("answers 403 before looking at the input", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "u3", role: "user" },
    } as never)
    expect((await ban("{")).status).toBe(403)
  })
})
