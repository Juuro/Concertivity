// @vitest-environment node
import { NextRequest } from "next/server"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { GET as orphanBands } from "../bands/orphans/route"
import { GET as activity } from "./activity/route"
import { GET as duplicates } from "./bands/duplicates/route"
import { GET as enrichmentFailed } from "./bands/enrichment-failed/route"
import { GET as missingImages } from "./bands/missing-images/route"
import { GET as missingLastfm } from "./bands/missing-lastfm/route"
import { GET as missingCity } from "./concerts/missing-city/route"
import { GET as orphanFestivals } from "./festivals/orphans/route"
import { GET as users } from "./users/route"

const { findMany, db } = vi.hoisted(() => {
  const findMany = vi.fn(async (_args: unknown) => [] as unknown[])
  const model = {
    findMany,
    count: vi.fn(async () => 0),
    groupBy: vi.fn(async () => []),
  }
  const db = new Proxy(
    {},
    {
      get: (_target, key) =>
        typeof key === "string" && key.startsWith("$")
          ? vi.fn(async () => [])
          : model,
    }
  )
  return { findMany, db }
})

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: vi.fn() }))
vi.mock("@/lib/auth", () => ({
  auth: {},
  getSession: vi.fn(async () => ({ user: { id: "a1", role: "admin" } })),
}))
vi.mock("@/lib/prisma", () => ({ prisma: db }))

type Handler = (request: NextRequest) => Promise<Response>
const call = (handler: Handler, query: string) =>
  handler(new NextRequest(`http://localhost/x?${query}`))

beforeEach(() => {
  findMany.mockClear()
})

const lists: [string, Handler, number][] = [
  ["users", users, 50],
  ["activity", activity, 20],
  ["orphan bands", orphanBands, 50],
  ["orphan festivals", orphanFestivals, 50],
  ["missing city", missingCity, 50],
  ["missing Last.fm", missingLastfm, 50],
  ["missing images", missingImages, 50],
  ["failed enrichment", enrichmentFailed, 50],
]

describe.each(lists)("%s paging", (_name, handler, fallback) => {
  test.each([
    ["limit=abc&offset=abc", "default", 0],
    ["limit=-5&offset=-1", 1, 0],
    ["limit=10000&offset=1e30", 100, 1],
    ["offset=100000000000000000000", "default", 1_000_000_000],
  ])("%s", async (query, take, skip) => {
    const res = await call(handler, query)
    expect(res.status).toBe(200)
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: take === "default" ? fallback : take,
        skip,
      })
    )
  })
})

describe("other admin queries", () => {
  test.each(["2", "-0.1"])("refuses threshold=%s", async (value) => {
    expect((await call(duplicates, `threshold=${value}`)).status).toBe(400)
    expect(findMany).not.toHaveBeenCalled()
  })

  test("uses the default for an unreadable threshold and limit", async () => {
    expect((await call(duplicates, "threshold=x&limit=x")).status).toBe(200)
  })

  test.each(["action", "targetType"])("refuses a long %s", async (key) => {
    const res = await call(activity, `${key}=${"a".repeat(201)}`)
    expect(res.status).toBe(400)
    expect(findMany).not.toHaveBeenCalled()
  })
})
