import * as Sentry from "@sentry/nextjs"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { headers } from "next/headers"
import { prisma } from "@/lib/prisma"
import { parseSupportingActIds } from "@/lib/concerts/transform"
import { getSubscriptionExportData } from "@/lib/paddle/gdpr"
import { redactWebhookPayload } from "@/lib/paddle/webhook-handler"
import { getExportFilename } from "@/lib/export"
import { enforceRateLimit } from "@/lib/rate-limit"

const exportQuerySchema = z.object({
  format: z.enum(["json", "csv"]).default("json"),
})

export async function GET(request: NextRequest) {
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

  const { searchParams } = new URL(request.url)
  const queryResult = exportQuerySchema.safeParse({
    format: searchParams.get("format") ?? undefined,
  })

  if (!queryResult.success) {
    return NextResponse.json(
      { error: "Invalid format. Use json or csv." },
      { status: 400 }
    )
  }

  const format = queryResult.data.format

  try {
    const userId = session.user.id

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        username: true,
        isPublic: true,
        currency: true,
        hideLocationPublic: true,
        hideCostPublic: true,
        paddleCustomerId: true,
        createdAt: true,
        updatedAt: true,
        emailVerified: true,
        includeUserIdInErrorReports: true,
        role: true,
        lifetimeInvited: true,
      },
    })

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const userConcerts = await prisma.userConcert.findMany({
      where: { userId },
      include: {
        concert: {
          include: {
            bands: {
              include: { band: { select: { name: true, slug: true } } },
              orderBy: { sortOrder: "asc" },
            },
            festival: { select: { name: true, slug: true, url: true } },
          },
        },
      },
      orderBy: { concert: { date: "desc" } },
    })

    const subscriptionExport = await getSubscriptionExportData(userId)

    const webhookEvents = user.paddleCustomerId
      ? await prisma.paddleWebhookEvent.findMany({
          where: { customerId: user.paddleCustomerId },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            eventType: true,
            createdAt: true,
            payload: true,
          },
        })
      : []
    const recentBillingEvents = webhookEvents.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      createdAt: e.createdAt.toISOString(),
      payload: redactWebhookPayload(e.payload),
    }))

    // Resolve all unique supporting-act band IDs in a single batch query.
    const allSupportingActIds = new Set<string>()
    for (const uc of userConcerts) {
      const acts = parseSupportingActIds(uc.supportingActIds)
      if (acts) {
        for (const act of acts) allSupportingActIds.add(act.bandId)
      }
    }
    const supportingBands =
      allSupportingActIds.size > 0
        ? await prisma.band.findMany({
            where: { id: { in: Array.from(allSupportingActIds) } },
            select: { id: true, name: true, slug: true },
          })
        : []
    const bandsById = new Map(supportingBands.map((b) => [b.id, b]))

    /**
     * Export data structure for the GDPR Art. 15 (access) / Art. 20 (portability)
     * download. CSV uses only `concerts`; JSON adds `feedback` below.
     *
     * Blocks:
     * - exportedAt: ISO timestamp of export generation
     * - user: profile, preferences, privacy settings, and account status
     *   (emailVerified, role, lifetimeInvited)
     * - subscription: Paddle subscription mirror
     * - recentBillingEvents: last 10 redacted Paddle webhook events
     * - concerts: attendance history with venues, dates, bands, costs, notes
     * - feedback (JSON only): the user's own feedback submissions
     *
     * Excluded: triage fields on feedback (internalNotes, ownerUserId, status,
     * priority, tags, GitHub link data), Account/Session rows (credentials,
     * tokens), ban fields, admin activity logs.
     */
    const exportData = {
      exportedAt: new Date().toISOString(),
      user,
      subscription: subscriptionExport,
      recentBillingEvents,
      concerts: userConcerts.map((uc) => {
        const supportingActs = (
          parseSupportingActIds(uc.supportingActIds) ?? []
        ).map((act) => {
          const b = bandsById.get(act.bandId)
          return {
            bandId: act.bandId,
            name: b?.name ?? null,
            slug: b?.slug ?? null,
            sortOrder: act.sortOrder,
          }
        })

        return {
          id: uc.concert.id,
          date: uc.concert.date.toISOString(),
          venue: uc.concert.venue,
          city: uc.concert.normalizedCity,
          latitude: uc.concert.latitude,
          longitude: uc.concert.longitude,
          isFestival: uc.concert.isFestival,
          festival: uc.concert.festival
            ? {
                name: uc.concert.festival.name,
                slug: uc.concert.festival.slug,
                url: uc.concert.festival.url,
              }
            : null,
          headliners: uc.concert.bands
            .filter((cb) => cb.isHeadliner)
            .map((cb) => ({
              name: cb.band.name,
              slug: cb.band.slug,
            })),
          supportingActs,
          cost: uc.cost ? uc.cost.toString() : null,
          notes: uc.notes,
        }
      }),
    }

    if (format === "csv") {
      const rows: string[][] = [
        [
          "Date",
          "Venue",
          "City",
          "Latitude",
          "Longitude",
          "Is Festival",
          "Festival Name",
          "Headliners",
          "Supporting Acts",
          "Cost",
          "Currency",
          "Notes",
        ],
      ]

      for (const concert of exportData.concerts) {
        const headlinerNames = concert.headliners.map((b) => b.name).join("; ")
        const supportingNames = concert.supportingActs
          .map((b) => b.name ?? b.bandId)
          .join("; ")

        rows.push([
          concert.date.split("T")[0],
          concert.venue ?? "",
          concert.city ?? "",
          concert.latitude.toString(),
          concert.longitude.toString(),
          concert.isFestival ? "Yes" : "No",
          concert.festival?.name ?? "",
          headlinerNames,
          supportingNames,
          concert.cost ?? "",
          user.currency,
          concert.notes ?? "",
        ])
      }

      const csv = rows
        .map((row) =>
          row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")
        )
        .join("\n")

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${getExportFilename("csv")}"`,
        },
      })
    }

    // Allow-list select: triage columns must never reach the export.
    const feedbackRows = await prisma.appFeedback.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        category: true,
        message: true,
        createdAt: true,
        pagePath: true,
        userAgent: true,
      },
    })
    const feedback = feedbackRows.map((f) => ({
      id: f.id,
      category: f.category,
      message: f.message,
      createdAt: f.createdAt.toISOString(),
      pagePath: f.pagePath,
      userAgent: f.userAgent,
    }))

    return new NextResponse(
      JSON.stringify({ ...exportData, feedback }, null, 2),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="${getExportFilename("json")}"`,
        },
      }
    )
  } catch (error) {
    Sentry.captureException(error)
    console.error("Error exporting user data:", error)
    return NextResponse.json(
      { error: "Failed to export data" },
      { status: 500 }
    )
  }
}
