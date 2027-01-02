import { prisma } from "../../prisma"

/**
 * Delete a user together with the concerts that nobody else attends.
 *
 * All or nothing. The order matters: deleting the user removes their
 * attendance and clears `Concert.userId`, and both are needed to find their
 * concerts. Attendance and lineup rows of a deleted concert cascade.
 *
 * The deprecated `Concert.userId` and `Concert.cost` are used only to erase old
 * data: they can hold the ticket price this user paid. A concert that names a
 * different deprecated owner is kept, because it may be that user's unmigrated
 * data.
 */
export async function deleteUserAndConcerts(userId: string): Promise<void> {
  await prisma.$transaction([
    prisma.concert.deleteMany({
      where: {
        attendees: { none: { userId: { not: userId } } },
        OR: [{ userId }, { userId: null, attendees: { some: { userId } } }],
      },
    }),
    prisma.concert.updateMany({ where: { userId }, data: { cost: null } }),
    prisma.user.delete({ where: { id: userId } }),
  ])
}
