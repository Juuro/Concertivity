import { prisma } from "./prisma"

export interface BanStatus {
  banned: boolean
  reason?: string | null
  expiresAt?: Date | null
}

/**
 * Check if a user is banned and handle auto-unban for expired bans.
 * Returns ban status with reason and expiration if still banned.
 */
export async function checkUserBan(userId: string): Promise<BanStatus> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      banned: true,
      banReason: true,
      banExpires: true,
      name: true,
      email: true,
    },
  })

  if (!user?.banned) {
    return { banned: false }
  }

  // Check if ban has expired
  if (user.banExpires && new Date(user.banExpires) < new Date()) {
    // Auto-unban the user. The filter repeats the condition, so that a new ban
    // saved since the read above is not lifted.
    const { count } = await prisma.user.updateMany({
      where: { id: userId, banned: true, banExpires: { lt: new Date() } },
      data: { banned: false, banReason: null, banExpires: null },
    })

    // Nothing lifted: the row has changed since the read, so look again.
    return count > 0 ? { banned: false } : checkUserBan(userId)
  }

  return {
    banned: true,
    reason: user.banReason,
    expiresAt: user.banExpires,
  }
}

/** True while a ban applies. An expired ban counts as lifted. */
export function isBanActive(user: {
  banned?: boolean | null
  banExpires?: Date | null
}): boolean {
  if (!user.banned) return false
  return !user.banExpires || user.banExpires > new Date()
}

/**
 * Bans a user, ends all their sessions and records the admin's action. Either
 * all of it applies or nothing. Returns false, and changes nothing, if another
 * admin's ban was saved first.
 */
export async function banUser({
  adminId,
  user,
  reason,
  expiresAt,
}: {
  adminId: string
  user: { id: string; name: string | null; email: string }
  reason: string | null
  expiresAt: Date | null
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: {
        id: user.id,
        OR: [{ banned: false }, { banExpires: { lte: new Date() } }],
      },
      data: { banned: true, banReason: reason, banExpires: expiresAt },
    })
    if (count === 0) return false

    // Also the sessions in which a banned admin acts as somebody else.
    await tx.session.deleteMany({
      where: { OR: [{ userId: user.id }, { impersonatedBy: user.id }] },
    })

    await tx.adminActivity.create({
      data: {
        userId: adminId,
        action: "user_ban",
        targetType: "user",
        targetId: user.id,
        details: {
          userName: user.name || user.email,
          reason,
          expiresAt: expiresAt?.toISOString(),
        },
      },
    })
    return true
  })
}
