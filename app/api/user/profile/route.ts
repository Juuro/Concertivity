import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { prisma } from "@/lib/prisma"
import {
  MAX_USERNAME_LENGTH,
  updateProfileSchema,
} from "@/lib/validations/profile"
import { parseBody } from "@/lib/validations/request"
import { enforceRateLimit } from "@/lib/rate-limit"

export async function PUT(request: NextRequest) {
  const session = await auth.api.getSession({
    headers: await headers(),
  })

  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const limited = await enforceRateLimit(request, {
    group: "mutation",
    userId: session.user.id,
  })
  if (limited) return limited

  const parsed = await parseBody(request, updateProfileSchema)
  if (!parsed.ok) return parsed.response
  const {
    username,
    isPublic,
    currency,
    hideLocationPublic,
    hideCostPublic,
    includeUserIdInErrorReports,
  } = parsed.data

  try {
    if (username && username.length > MAX_USERNAME_LENGTH) {
      const stored = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { username: true },
      })
      if (stored?.username !== username) {
        return NextResponse.json(
          {
            error: `Username can be at most ${MAX_USERNAME_LENGTH} characters`,
          },
          { status: 400 }
        )
      }
    }

    // Check username uniqueness (if changed)
    if (username) {
      const existingUser = await prisma.user.findFirst({
        where: {
          username,
          id: { not: session.user.id },
        },
      })

      if (existingUser) {
        return NextResponse.json(
          { error: "Username is already taken" },
          { status: 409 }
        )
      }
    }

    // Update user
    const updatedUser = await prisma.user.update({
      where: { id: session.user.id },
      data: {
        username: username || null,
        isPublic: isPublic || false,
        hideLocationPublic: hideLocationPublic ?? true,
        hideCostPublic: hideCostPublic ?? true,
        ...(typeof includeUserIdInErrorReports === "boolean" && {
          includeUserIdInErrorReports,
        }),
        ...(currency && { currency }),
      },
    })

    return NextResponse.json({
      id: updatedUser.id,
      email: updatedUser.email,
      name: updatedUser.name,
      username: updatedUser.username,
      isPublic: updatedUser.isPublic,
      currency: updatedUser.currency,
      hideLocationPublic: updatedUser.hideLocationPublic,
      hideCostPublic: updatedUser.hideCostPublic,
      includeUserIdInErrorReports: updatedUser.includeUserIdInErrorReports,
    })
  } catch (error: any) {
    Sentry.captureException(error)
    console.error("Error updating profile:", error)

    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "Username is already taken" },
        { status: 409 }
      )
    }

    return NextResponse.json(
      { error: "Failed to update profile" },
      { status: 500 }
    )
  }
}
