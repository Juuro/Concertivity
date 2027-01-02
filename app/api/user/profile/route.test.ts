// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { getSession } from "@/lib/auth"
import { PUT } from "./route"

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
}))

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({ getSession: vi.fn() }))
vi.mock("@/lib/ban", () => ({
  checkUserBan: async () => ({ banned: false }),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))

const put = (body: unknown) =>
  PUT(
    new NextRequest("http://localhost/api/user/profile", {
      method: "PUT",
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  )

const settings = {
  username: "tool-fan",
  isPublic: true,
  currency: "EUR",
  hideLocationPublic: true,
  hideCostPublic: false,
  includeUserIdInErrorReports: false,
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getSession).mockResolvedValue({
    user: { id: "u1" },
  } as never)
  db.user.update.mockResolvedValue({ id: "u1" })
})

describe("PUT /api/user/profile input", () => {
  test.each([
    ["unreadable body", "{"],
    ["an unknown currency", { currency: "XXX" }],
    ["a bad username", { username: "Tool Fan" }],
    ["a number as username", { username: 5 }],
    ["a new long username", { username: "a".repeat(51) }],
    ["a text switch", { isPublic: "false" }],
    ["a null switch", { hideCostPublic: null }],
    [
      "a valid field next to an invalid one",
      { currency: "USD", isPublic: null },
    ],
  ])("refuses %s", async (_label, body) => {
    expect((await put(body)).status).toBe(400)
    expect(db.user.update).not.toHaveBeenCalled()
  })

  test("saves what the settings page sends", async () => {
    expect((await put(settings)).status).toBe(200)
    expect(db.user.update).toHaveBeenCalledWith({
      where: { id: "u1" },
      data: settings,
    })
  })

  test("accepts an empty username as none", async () => {
    await put({ ...settings, username: "" })
    expect(db.user.update.mock.calls[0][0].data.username).toBeNull()
  })

  test("keeps a longer username that is already saved", async () => {
    const username = "a".repeat(60)
    db.user.findUnique.mockResolvedValue({ username })
    expect((await put({ ...settings, username })).status).toBe(200)
    expect(db.user.findUnique).toHaveBeenCalledWith({
      where: { id: "u1" },
      select: { username: true },
    })
  })
})

describe("PUT /api/user/profile with omitted fields", () => {
  // toHaveBeenCalledWith would accept extra keys that are set to undefined.
  const written = () => db.user.update.mock.calls[0][0]

  test.each([
    { username: "new-name" },
    { currency: "USD" },
    { isPublic: true },
    { isPublic: false },
    { hideLocationPublic: true },
    { hideLocationPublic: false },
    { hideCostPublic: true },
    { hideCostPublic: false },
    { includeUserIdInErrorReports: true },
    { includeUserIdInErrorReports: false },
  ])("writes only %j", async (body) => {
    expect((await put(body)).status).toBe(200)
    expect(written()).toStrictEqual({ where: { id: "u1" }, data: body })
  })

  test.each([{ username: null }, { username: "" }])(
    "removes only the username for %j",
    async (body) => {
      expect((await put(body)).status).toBe(200)
      expect(written().data).toStrictEqual({ username: null })
    }
  )

  test.each([{ currency: null }, { currency: "" }])(
    "writes nothing for %j",
    async (body) => {
      expect((await put(body)).status).toBe(200)
      expect(written().data).toStrictEqual({})
    }
  )

  test("returns the current profile for an empty object", async () => {
    const profile = { id: "u1", email: "a@b.c", name: "A", ...settings }
    db.user.update.mockResolvedValue(profile)
    const res = await put({})
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(profile)
    expect(written()).toStrictEqual({ where: { id: "u1" }, data: {} })
  })

  test("leaves a longer saved username alone", async () => {
    db.user.findUnique.mockResolvedValue({ username: "a".repeat(60) })
    expect((await put({ isPublic: true })).status).toBe(200)
    expect(db.user.findUnique).not.toHaveBeenCalled()
    expect(written().data).toStrictEqual({ isPublic: true })
  })
})
