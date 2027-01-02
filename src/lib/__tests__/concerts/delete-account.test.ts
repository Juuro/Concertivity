import { beforeEach, describe, expect, test, vi } from "vitest"
import { prisma } from "@/lib/prisma"
import { deleteUserAndConcerts } from "@/lib/concerts/mutations/delete-account"

vi.mock("@/lib/prisma", () => ({
  prisma: {
    concert: { deleteMany: vi.fn(), updateMany: vi.fn() },
    user: { delete: vi.fn() },
    $transaction: vi.fn(),
  },
}))

const transaction = vi.mocked(prisma.$transaction)

beforeEach(() => {
  vi.resetAllMocks()
  // Stand-ins for the pending queries, so that their order can be checked.
  vi.mocked(prisma.concert.deleteMany).mockReturnValue("concerts" as never)
  vi.mocked(prisma.concert.updateMany).mockReturnValue("prices" as never)
  vi.mocked(prisma.user.delete).mockReturnValue("user" as never)
})

describe("deleteUserAndConcerts", () => {
  test("deletes only the user's concerts that nobody else attends or owns", async () => {
    await deleteUserAndConcerts("user-1")
    expect(prisma.concert.deleteMany).toHaveBeenCalledExactlyOnceWith({
      where: {
        attendees: { none: { userId: { not: "user-1" } } },
        OR: [
          { userId: "user-1" },
          // `userId: null` keeps concerts with a different deprecated owner.
          { userId: null, attendees: { some: { userId: "user-1" } } },
        ],
      },
    })
  })

  test("clears the old ticket price on concerts that stay", async () => {
    await deleteUserAndConcerts("user-1")
    expect(prisma.concert.updateMany).toHaveBeenCalledExactlyOnceWith({
      where: { userId: "user-1" },
      data: { cost: null },
    })
  })

  test("runs everything in one transaction and deletes the user last", async () => {
    await deleteUserAndConcerts("user-1")
    expect(prisma.user.delete).toHaveBeenCalledExactlyOnceWith({
      where: { id: "user-1" },
    })
    expect(transaction).toHaveBeenCalledExactlyOnceWith([
      "concerts",
      "prices",
      "user",
    ])
  })

  test("passes on a failed transaction", async () => {
    transaction.mockRejectedValue(new Error("db down"))
    await expect(deleteUserAndConcerts("user-1")).rejects.toThrow("db down")
  })
})
