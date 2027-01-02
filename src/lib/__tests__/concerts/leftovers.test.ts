import { beforeEach, describe, expect, test, vi } from "vitest"
import {
  countLeftoverConcerts,
  deleteLeftoverConcerts,
  type ConcertClient,
} from "@/lib/concerts/leftovers"

const concert = { count: vi.fn(), deleteMany: vi.fn() }
const client = { concert } as unknown as ConcertClient

beforeEach(() => {
  vi.resetAllMocks()
})

describe("countLeftoverConcerts", () => {
  test("counts concerts with an old owner separately and deletes nothing", async () => {
    concert.count.mockImplementation(async ({ where }) =>
      where.userId === null ? 5 : 2
    )
    await expect(countLeftoverConcerts(client)).resolves.toEqual({
      leftover: 5,
      keptWithOwner: 2,
    })
    expect(concert.count).toHaveBeenCalledTimes(2)
    expect(concert.count).toHaveBeenCalledWith({
      where: { attendees: { none: {} }, userId: null },
    })
    expect(concert.count).toHaveBeenCalledWith({
      where: { attendees: { none: {} }, userId: { not: null } },
    })
    expect(concert.deleteMany).not.toHaveBeenCalled()
  })
})

describe("deleteLeftoverConcerts", () => {
  test("has both conditions in the delete itself", async () => {
    concert.deleteMany.mockResolvedValue({ count: 3 })
    await expect(deleteLeftoverConcerts(client)).resolves.toBe(3)
    expect(concert.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: { attendees: { none: {} }, userId: null },
    })
  })
})
