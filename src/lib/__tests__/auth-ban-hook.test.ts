// @vitest-environment node
import { betterAuth } from "better-auth"
import { memoryAdapter } from "better-auth/adapters/memory"
import { admin } from "better-auth/plugins/admin"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { refuseBannedCaller, refuseBannedSession } from "@/lib/auth-ban-hook"
import { checkUserBan } from "@/lib/ban"

vi.mock("@/lib/ban", () => ({ checkUserBan: vi.fn() }))

const BASE = "http://localhost:3000"
const checkBan = vi.mocked(checkUserBan)

type Row = Record<string, unknown>
let db: Record<"user" | "session" | "account" | "verification", Row[]>
let auth: { handler: (request: Request) => Promise<Response> }

const call = (path: string, body: unknown, cookie = "") =>
  auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", origin: BASE, cookie },
      body: JSON.stringify(body),
    })
  )

/** Signs up and returns the cookies, including the cached session. */
async function signUp(name: string) {
  const res = await call("/sign-up/email", {
    name,
    email: `${name}@example.test`,
    password: "long-enough-password",
  })
  expect(res.status).toBe(200)
  return cookiesOf(res)
}
const row = (name: string) => db.user.find((user) => user.name === name)!

/** The cookies a browser would send next: the last one set wins. */
const cookiesOf = (res: Response) => {
  const jar = new Map<string, string>()
  for (const cookie of res.headers.getSetCookie()) {
    const pair = cookie.split(";")[0]
    jar.set(pair.slice(0, pair.indexOf("=")), pair)
  }
  return [...jar.values()].join("; ")
}

const banOnly = (name: string) =>
  checkBan.mockImplementation(async (id) => ({ banned: id === row(name).id }))

let adminCookie: string
let bobCookie: string

// The real Better Auth with the admin plugin, so that its routes are tested.
beforeEach(async () => {
  vi.resetAllMocks()
  checkBan.mockResolvedValue({ banned: false })
  db = { user: [], session: [], account: [], verification: [] }
  auth = betterAuth({
    baseURL: BASE,
    secret: "a-secret-that-is-only-used-in-this-test",
    database: memoryAdapter(db),
    emailAndPassword: { enabled: true },
    plugins: [admin()],
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    hooks: { before: refuseBannedCaller },
    databaseHooks: {
      session: {
        create: { before: (session) => refuseBannedSession(session) },
      },
    },
  })
  adminCookie = await signUp("admin")
  await signUp("ann")
  bobCookie = await signUp("bob")
  Object.assign(row("admin"), { role: "admin" })
  Object.assign(row("ann"), { banned: true })
})

const unban = (name: string, cookie = adminCookie) =>
  call("/admin/unban-user", { userId: row(name).id }, cookie)

describe("refuseBannedCaller", () => {
  test("lets an admin through", async () => {
    expect((await unban("ann")).status).toBe(200)
    expect(row("ann").banned).toBe(false)
  })

  test("keeps a banned admin from lifting their own ban", async () => {
    Object.assign(row("admin"), { banned: true })
    checkBan.mockResolvedValue({ banned: true })

    expect((await unban("admin")).status).toBe(403)
    expect(row("admin").banned).toBe(true)
    expect(checkBan).toHaveBeenLastCalledWith(row("admin").id)
  })

  test("refuses when the ban cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    checkBan.mockRejectedValue(new Error("db down"))

    const status = await unban("ann").then(
      (res) => res.status,
      () => 500
    )

    expect(status).toBe(500)
    expect(row("ann").banned).toBe(true)
  })

  test("refuses callers without a session", async () => {
    expect((await unban("ann", "")).status).toBe(401)
    expect(row("ann").banned).toBe(true)
  })

  test("checks the admin in an impersonated session", async () => {
    Object.assign(db.session[0], {
      userId: row("ann").id,
      impersonatedBy: row("admin").id,
    })
    checkBan.mockResolvedValue({ banned: true })

    const res = await call("/admin/stop-impersonating", {}, adminCookie)

    expect(res.status).toBe(403)
    expect(checkBan).toHaveBeenLastCalledWith(row("admin").id)
  })

  test("lets an admin leave the deleted session of a banned user", async () => {
    const res = await call(
      "/admin/impersonate-user",
      { userId: row("bob").id },
      adminCookie
    )
    expect(res.status).toBe(200)
    db.session = db.session.filter((s) => s.userId !== row("bob").id)
    banOnly("bob")

    const back = await call("/admin/stop-impersonating", {}, cookiesOf(res))

    expect(back.status).toBe(200)
    expect((await back.json()).user.id).toBe(row("admin").id)
  })

  test.each(["/update-user", "/update-session"])(
    "keeps a deleted session from being renewed through %s",
    async (path) => {
      db.session = []

      const res = await call(path, { name: "x" }, adminCookie)

      expect(res.status).toBe(401)
      expect(row("admin")).toBeDefined()
    }
  )

  test("refuses a banned user on /update-user, and only them", async () => {
    expect((await call("/update-user", { image: "a" }, bobCookie)).status).toBe(
      200
    )
    banOnly("bob")
    expect((await call("/update-user", { image: "b" }, bobCookie)).status).toBe(
      403
    )
    expect(row("bob").image).toBe("a")
  })

  test("leaves other routes alone", async () => {
    checkBan.mockClear()
    checkBan.mockResolvedValue({ banned: true })
    expect((await call("/sign-out", {}, adminCookie)).status).toBe(200)
    expect(checkBan).not.toHaveBeenCalled()
  })
})

describe("refuseBannedSession", () => {
  const session = { userId: "u1", impersonatedBy: "admin1" }

  test.each(["u1", "admin1"])("refuses when %s is banned", async (banned) => {
    checkBan.mockImplementation(async (id) => ({ banned: id === banned }))
    await expect(refuseBannedSession(session)).rejects.toThrow(
      "Your account has been suspended"
    )
  })

  test("allows a session when nobody is banned", async () => {
    await expect(refuseBannedSession(session)).resolves.toBeUndefined()
  })
})
