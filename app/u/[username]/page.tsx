import { notFound } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getConcertsPaginated } from "@/lib/concerts/pagination"
import { getUserConcerts } from "@/lib/concerts/read"
import { applyPublicProfilePrivacy } from "@/lib/concerts/public-privacy"
import {
  getUserConcertStatistics,
  getUserConcertCounts,
  getUserUniqueBandCount,
} from "@/lib/concerts/stats"
import Header from "@/components/Header/header"
import ConcertListInfinite from "@/components/ConcertList/ConcertListInfinite"
import StatisticsWidgetServer from "@/components/StatisticsWidget/StatisticsWidgetServer"
import StatCard from "@/components/StatCard/StatCard"
import ConcertCount from "@/components/ConcertCount/concertCount"
import MapClient from "@/components/MapClient"
import { FEATURE_FLAGS, isFeatureEnabled } from "@/utils/featureFlags"
import { isBanActive } from "@/lib/ban"
import { baseOpenGraph, siteUrl } from "@/utils/seo"
import "./profile.scss"
import Image from "next/image"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>
}) {
  const { username } = await params

  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      name: true,
      username: true,
      isPublic: true,
      image: true,
      banned: true,
      banExpires: true,
    },
  })

  if (!user || !user.isPublic || isBanActive(user)) {
    return { title: "Profile Not Found" }
  }

  const displayName = user.name || user.username
  const profileUrl = `${siteUrl}/u/${user.username}`

  return {
    title: `${displayName}'s concert history`,
    description: `Explore ${displayName}'s live music journey on Concertivity — every concert, band, and city tracked.`,
    // Shareable by link, but kept out of search results.
    robots: { index: false },
    alternates: { canonical: profileUrl },
    openGraph: {
      ...baseOpenGraph,
      title: `${displayName}'s concert history`,
      description: `Explore ${displayName}'s live music journey on Concertivity — every concert, band, and city tracked.`,
      url: profileUrl,
      type: "profile",
      // Without an avatar the default image from baseOpenGraph applies.
      ...(user.image && { images: [{ url: user.image }] }),
    },
    twitter: {
      // The wide default image would be cropped by the square summary card.
      card: user.image ? "summary" : "summary_large_image",
      title: `${displayName}'s concert history`,
      description: `Explore ${displayName}'s live music journey on Concertivity.`,
    },
  }
}

export default async function PublicProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>
  searchParams: Promise<{ cursor?: string }>
}) {
  const { username } = await params
  const { cursor } = await searchParams

  const user = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      name: true,
      username: true,
      image: true,
      isPublic: true,
      banned: true,
      banExpires: true,
      hideLocationPublic: true,
      hideCostPublic: true,
      currency: true,
    },
  })

  if (!user || !user.isPublic || isBanActive(user)) {
    notFound()
  }

  // Fetch initial paginated concerts
  const initialData = await getConcertsPaginated(cursor, 20, "forward", {
    userId: user.id,
    isPublic: true,
  })

  const hideLocation = user.hideLocationPublic
  const hideCost = user.hideCostPublic
  const showStatisticsWidget = isFeatureEnabled(
    FEATURE_FLAGS.ENABLE_STATISTICS_WIDGET,
    false
  )

  // Everything handed to a client component ends up in the page source, so
  // strip private data here. Hiding it in the UI is not enough.
  const privacy = { hideLocation, hideCost }
  const initialConcerts = applyPublicProfilePrivacy(initialData.items, privacy)

  // Calculate statistics using separate count/aggregation queries
  const [
    uniqueBands,
    userConcertCoords,
    uniqueYearsData,
    userStats,
    userCounts,
    allUserConcerts,
  ] = await Promise.all([
    getUserUniqueBandCount(user.id),
    hideLocation
      ? Promise.resolve([])
      : prisma.concert.findMany({
          where: {
            attendees: { some: { userId: user.id } },
            normalizedCity: { not: null },
          },
          select: { normalizedCity: true },
          distinct: ["normalizedCity"],
        }),
    prisma.concert.findMany({
      where: { attendees: { some: { userId: user.id } } },
      select: { date: true },
    }),
    showStatisticsWidget
      ? getUserConcertStatistics(user.id)
      : Promise.resolve(null),
    getUserConcertCounts(user.id),
    hideLocation ? Promise.resolve([]) : getUserConcerts(user.id),
  ])

  const uniqueCities = userConcertCoords.length
  const years = new Set(
    uniqueYearsData.map((c) => new Date(c.date).getFullYear())
  )

  const concertsForMap = applyPublicProfilePrivacy(
    allUserConcerts,
    privacy
  ).map((c) => ({
    ...c,
    bands: c.bands.map((b) => ({
      id: b.id,
      name: b.name,
      slug: b.slug,
      url: b.url,
    })),
    festival: c.festival
      ? {
          fields: {
            name: c.festival.fields.name,
            url: c.festival.fields.url ?? undefined,
          },
        }
      : null,
  }))

  const profileUrl = `${siteUrl}/u/${user.username}`
  const displayName = user.name || user.username

  const profileJsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    mainEntity: {
      "@type": "Person",
      name: displayName,
      identifier: user.username,
      url: profileUrl,
      image: user.image ?? undefined,
      description: `Concert history of ${displayName} — tracked with Concertivity`,
    },
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // Escape "<" so user-controlled values cannot close the script tag
          __html: JSON.stringify(profileJsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <Header siteTitle="Concertivity" />
      <main className="container">
        <div className="public-profile">
          <div className="public-profile__header">
            {user.image ? (
              <Image
                src={user.image}
                alt={user.name || user.username || ""}
                className="public-profile__avatar"
                width={80}
                height={80}
              />
            ) : (
              <div className="public-profile__avatar public-profile__avatar--placeholder">
                {(user.name || user.username || "U")[0].toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="public-profile__name">
                {user.name || user.username}
                <ConcertCount counts={userCounts} />
              </h1>
              <p className="public-profile__username">@{user.username}</p>
            </div>
          </div>

          {showStatisticsWidget && userStats && userStats.totalPast > 0 && (
            <StatisticsWidgetServer
              statistics={userStats}
              hideCityChart={hideLocation}
            />
          )}

          <div className="public-profile__stats">
            <StatCard value={userCounts.past} label="Concerts" />
            <StatCard value={uniqueBands} label="Bands" />
            {!hideLocation && <StatCard value={uniqueCities} label="Cities" />}
            <StatCard value={years.size} label="Years" />
          </div>

          {!hideLocation && concertsForMap.length > 0 && (
            <div className="public-profile__map">
              <h2 className="public-profile__section-title">Concert Map</h2>
              <MapClient concerts={concertsForMap} allowFullscreen />
            </div>
          )}

          {initialData.items.length === 0 && !cursor ? (
            <div className="public-profile__empty">
              <p>No concerts to show yet.</p>
            </div>
          ) : (
            <div className="public-profile__concerts">
              <h2 className="public-profile__section-title">Concert History</h2>
              <ConcertListInfinite
                initialConcerts={initialConcerts}
                initialNextCursor={initialData.nextCursor}
                initialHasMore={initialData.hasMore}
                initialHasPrevious={initialData.hasPrevious}
                filterParams={{ username }}
                hideLocation={hideLocation}
                hideCost={hideCost}
                currency={hideCost ? undefined : user.currency}
                profileUserId={user.id}
              />
            </div>
          )}
        </div>
      </main>
    </>
  )
}
