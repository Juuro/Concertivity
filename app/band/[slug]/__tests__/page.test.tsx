import { render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, test, vi } from "vitest"
import BandPage, { generateMetadata } from "../page"

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  getBand: vi.fn(),
  after: vi.fn(),
  enrich: vi.fn(),
  spent: vi.fn(),
}))

vi.mock("next/server", () => ({ after: mocks.after }))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("next/navigation", () => ({
  // Both end the rendering in Next.js.
  notFound: () => {
    throw new Error("not found")
  },
  redirect: (url: string) => {
    throw new Error(`redirect to ${url}`)
  },
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock("@/lib/auth", () => ({ getSession: mocks.session }))
vi.mock("@/lib/bands", () => ({
  getBandBySlugLight: mocks.getBand,
  enrichBandData: mocks.enrich,
}))
vi.mock("@/lib/concerts/stats", () => ({
  getUserConcertCounts: vi.fn(async () => ({ past: 0, future: 0 })),
  getUserBandConcertCounts: vi.fn(async () => ({ past: 0, future: 0 })),
}))
vi.mock("@/lib/concerts/pagination", () => ({
  getConcertsPaginated: vi.fn(async () => ({ items: [] })),
}))
vi.mock("@/lib/concerts/spending", () => ({
  getUserTotalSpent: mocks.spent,
}))
vi.mock("../../../../src/components/layout-client", () => ({
  default: ({ children }: { children: ReactNode }) => children,
}))
vi.mock("../../../../src/components/ConcertList/ConcertListInfinite", () => ({
  default: () => null,
}))
vi.mock("../../../../src/components/ConcertCount/concertCount", () => ({
  default: () => null,
}))
vi.mock("../BandEditToggle", () => ({ default: () => null }))
vi.mock("@/components/Toast/Toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}))

const band = {
  id: "b1",
  name: "Tool",
  slug: "tool",
  url: "/band/tool/",
  imageUrl: "https://img.example/a.jpg",
  imageEnrichedAt: null as Date | null,
  websiteUrl: null as string | null,
  genres: [] as string[],
}

async function open(
  overrides: Partial<
    Omit<typeof band, "imageUrl"> & { imageUrl: string | null }
  > = {}
) {
  mocks.getBand.mockResolvedValue({ ...band, ...overrides })
  return render(
    await BandPage({
      params: Promise.resolve({ slug: "tool" }),
      searchParams: Promise.resolve({}),
    })
  )
}
const retry = () =>
  screen.queryByRole("button", { name: "Retry fetching band data" })

beforeEach(() => {
  mocks.after.mockReset()
  mocks.enrich.mockReset()
  mocks.spent.mockResolvedValue({ total: 0, currency: "EUR" })
  mocks.session.mockResolvedValue({ user: { id: "u1", role: "admin" } })
})

describe("band page", () => {
  test("shows the first five genres and no other link or text about the band", async () => {
    const genres = ["one", "two", "three", "four", "five", "six"]
    const { container } = await open({ genres })
    for (const genre of genres.slice(0, 5)) {
      expect(screen.getByText(genre)).toBeInTheDocument()
    }
    expect(screen.queryByText("six")).not.toBeInTheDocument()
    expect(container.querySelectorAll("a")).toHaveLength(0)
  })

  test("offers admins a retry only when the image is missing", async () => {
    const { unmount } = await open()
    expect(retry()).not.toBeInTheDocument()
    unmount()
    await open({ imageUrl: null })
    expect(retry()).toBeInTheDocument()
  })

  test("offers other users no retry", async () => {
    mocks.session.mockResolvedValue({ user: { id: "u2", role: "user" } })
    await open({ imageUrl: null })
    expect(retry()).not.toBeInTheDocument()
  })

  test("looks for an image in the background, but only once", async () => {
    await open({ imageUrl: null })
    expect(mocks.after).toHaveBeenCalledOnce()
    await mocks.after.mock.calls[0][0]()
    expect(mocks.enrich).toHaveBeenCalledWith("b1", "Tool", {
      imageOnly: true,
    })

    mocks.after.mockReset()
    await open({ imageUrl: null, imageEnrichedAt: new Date(0) })
    await open()
    expect(mocks.after).not.toHaveBeenCalled()
  })

  test("shows the website and the money spent", async () => {
    mocks.spent.mockResolvedValue({ total: 12.5, currency: "EUR" })
    await open({ websiteUrl: "https://tool.example/" })
    expect(screen.getByRole("link", { name: "Visit website" })).toHaveAttribute(
      "href",
      "https://tool.example/"
    )
    expect(screen.getByText("12.50 EUR spent")).toBeInTheDocument()
  })

  test("sends visitors to the login and answers not found for unknown bands", async () => {
    mocks.session.mockResolvedValueOnce(null)
    await expect(open()).rejects.toThrow("redirect to /login")

    mocks.getBand.mockResolvedValue(null)
    await expect(
      BandPage({
        params: Promise.resolve({ slug: "nobody" }),
        searchParams: Promise.resolve({}),
      })
    ).rejects.toThrow("not found")
  })

  test("is titled with the band name, or the address for unknown bands", async () => {
    const title = async () =>
      (await generateMetadata({ params: Promise.resolve({ slug: "tool" }) }))
        .title
    mocks.getBand.mockResolvedValueOnce(band)
    await expect(title()).resolves.toBe("Tool | Concerts")
    mocks.getBand.mockResolvedValueOnce(null)
    await expect(title()).resolves.toBe("tool | Concerts")
  })
})
