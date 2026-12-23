"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import ConcertCard from "../ConcertCard/concertCard"
import ConcertCardSkeleton from "../ConcertCard/ConcertCardSkeleton"
import { useSession } from "@/lib/auth-client"
import type { TransformedConcert } from "@/lib/concerts/types"
import "./concertListInfinite.scss"
import { rateLimitMessage } from "@/utils/rateLimitMessage"

interface ConcertListInfiniteProps {
  initialConcerts: TransformedConcert[]
  initialNextCursor: string | null
  initialHasMore: boolean
  initialHasPrevious: boolean
  filterParams?: Record<string, string>
  showEditButtons?: boolean
  currentUserId?: string
  profileUserId?: string // For public profile pages - enables edit buttons if viewer owns this profile
  hideLocation?: boolean
  hideCost?: boolean
  currency?: string
}

const ConcertListInfinite: React.FC<ConcertListInfiniteProps> = ({
  initialConcerts,
  initialNextCursor,
  initialHasMore,
  initialHasPrevious,
  filterParams = {},
  showEditButtons = false,
  currentUserId,
  profileUserId,
  hideLocation = false,
  hideCost = false,
  currency,
}) => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { data: session } = useSession()

  // For public profile pages, enable edit buttons if the viewer owns the profile
  const isViewingOwnProfile = Boolean(
    profileUserId && session?.user?.id === profileUserId
  )
  const shouldShowEditButtons = showEditButtons || isViewingOwnProfile
  const effectiveUserId = currentUserId || session?.user?.id

  const [concerts, setConcerts] =
    useState<TransformedConcert[]>(initialConcerts)
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor)
  const [hasMore, setHasMore] = useState(initialHasMore)
  const [hasPrevious, setHasPrevious] = useState(initialHasPrevious)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadingEarlier, setLoadingEarlier] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  const observerRef = useRef<IntersectionObserver | null>(null)
  const loadMoreRef = useRef<HTMLDivElement>(null)
  // Set while a page could not be loaded. For the next page this also stops
  // scrolling from retrying it: only the retry button does.
  const [loadError, setLoadError] = useState<string | null>(null)
  const [recentError, setRecentError] = useState<string | null>(null)

  // Build query string from filter params
  const buildQueryString = useCallback(
    (additionalParams: Record<string, string> = {}) => {
      const params = new URLSearchParams({
        ...filterParams,
        ...additionalParams,
      })
      return params.toString()
    },
    [filterParams]
  )

  // Fetch more concerts (forward direction — older / toward past)
  const loadMore = useCallback(async () => {
    if (loadingMore || loadingEarlier || !hasMore || !nextCursor) return

    setLoadError(null)
    setLoadingMore(true)
    setRetryCount(0)

    const fetchWithRetry = async (attempt: number): Promise<void> => {
      try {
        const queryString = buildQueryString({
          cursor: nextCursor,
          limit: "20",
          direction: "forward",
        })
        const res = await fetch(`/api/concerts?${queryString}`)

        if (!res.ok) {
          const limited = rateLimitMessage(
            res.status,
            await res.json().catch(() => null)
          )
          if (limited) {
            setLoadError(limited)
            return
          }
          throw new Error("Failed to fetch concerts")
        }

        const data = await res.json()

        setConcerts((prev) => [...prev, ...data.items])
        setNextCursor(data.nextCursor)
        setHasMore(data.hasMore)

        // Update URL with the latest cursor for deep linking
        const lastConcertId = data.items[data.items.length - 1]?.id
        if (lastConcertId) {
          const params = new URLSearchParams(searchParams.toString())
          params.set("cursor", lastConcertId)
          router.replace(`?${params.toString()}`, { scroll: false })
        }
      } catch (error) {
        if (attempt === 0) {
          // First failure - retry once automatically
          setRetryCount(1)
          await fetchWithRetry(1)
        } else {
          // Second failure - wait for a manual retry
          setLoadError("Failed to load more concerts")
        }
      }
    }

    await fetchWithRetry(0)
    setLoadingMore(false)
  }, [
    nextCursor,
    hasMore,
    loadingMore,
    loadingEarlier,
    router,
    searchParams,
    buildQueryString,
  ])

  // Fetch more recent concerts (backward — newer than first visible row)
  const loadMoreRecent = useCallback(async () => {
    if (loadingEarlier || loadingMore || !hasPrevious) return

    const firstConcertId = concerts[0]?.id
    if (!firstConcertId) return

    setRecentError(null)
    setLoadingEarlier(true)

    const fetchWithRetry = async (attempt: number): Promise<void> => {
      try {
        const queryString = buildQueryString({
          cursor: firstConcertId,
          limit: "20",
          direction: "backward",
        })
        const res = await fetch(`/api/concerts?${queryString}`)

        if (!res.ok) {
          const limited = rateLimitMessage(
            res.status,
            await res.json().catch(() => null)
          )
          if (limited) {
            setRecentError(limited)
            return
          }
          throw new Error("Failed to fetch concerts")
        }

        const data = await res.json()

        setConcerts((prev) => {
          const existingIds = new Set(prev.map((c) => c.id))
          const incoming = (data.items as TransformedConcert[]).filter(
            (c) => !existingIds.has(c.id)
          )
          return [...incoming, ...prev]
        })
        setHasPrevious(data.hasPrevious)

        if (!data.hasPrevious) {
          const params = new URLSearchParams(searchParams.toString())
          params.delete("cursor")
          router.replace(`?${params.toString()}`, { scroll: false })
        }
      } catch (error) {
        if (attempt === 0) {
          await fetchWithRetry(1)
        } else {
          setRecentError("Failed to load more recent concerts")
        }
      }
    }

    await fetchWithRetry(0)
    setLoadingEarlier(false)
  }, [
    concerts,
    hasPrevious,
    loadingEarlier,
    loadingMore,
    router,
    searchParams,
    buildQueryString,
  ])

  // Set up IntersectionObserver for infinite scroll
  useEffect(() => {
    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (
          entries[0].isIntersecting &&
          hasMore &&
          !loadingMore &&
          !loadingEarlier &&
          !loadError
        ) {
          loadMore()
        }
      },
      { rootMargin: "200px" }
    )

    if (loadMoreRef.current) {
      observerRef.current.observe(loadMoreRef.current)
    }

    return () => observerRef.current?.disconnect()
  }, [loadMore, hasMore, loadingMore, loadingEarlier, loadError])

  // Re-observe when nextCursor changes
  useEffect(() => {
    if (loadMoreRef.current && observerRef.current) {
      observerRef.current.observe(loadMoreRef.current)
    }
  }, [nextCursor])

  return (
    <div className="concert-list-infinite">
      {hasPrevious && (
        <div className="concert-list-infinite__load-more-recent">
          <button
            type="button"
            onClick={loadMoreRecent}
            disabled={loadingEarlier}
            className="load-more-recent-btn"
            aria-label={
              loadingEarlier
                ? "Loading more recent concerts"
                : "Load more recent concerts above this list"
            }
          >
            {loadingEarlier ? "Loading..." : "↑ Load more recent concerts"}
          </button>
        </div>
      )}

      {recentError && (
        <div className="concert-list-infinite__refused" role="alert">
          <p>{recentError}</p>
          <button
            type="button"
            className="load-more-recent-btn"
            onClick={loadMoreRecent}
          >
            Try again
          </button>
        </div>
      )}

      {loadingEarlier && (
        <ul className="list-unstyled">
          {Array.from({ length: 3 }).map((_, i) => (
            <ConcertCardSkeleton key={`skeleton-more-recent-${i}`} />
          ))}
        </ul>
      )}

      {/* Concert List */}
      <ul className="list-unstyled">
        {concerts.map((concert) => (
          <ConcertCard
            key={concert.id}
            concert={concert}
            showEditButton={shouldShowEditButtons}
            currentUserId={effectiveUserId}
            animated
            hideLocation={hideLocation}
            hideCost={hideCost}
            currency={currency}
          />
        ))}
      </ul>

      {/* Loading more skeletons */}
      {loadingMore && (
        <ul className="list-unstyled">
          {Array.from({ length: 3 }).map((_, i) => (
            <ConcertCardSkeleton key={`skeleton-more-${i}`} />
          ))}
        </ul>
      )}

      {loadError && (
        <div className="concert-list-infinite__refused" role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            className="load-more-recent-btn"
            onClick={loadMore}
          >
            Try again
          </button>
        </div>
      )}

      {/* Intersection observer target */}
      <div ref={loadMoreRef} className="concert-list-infinite__sentinel" />

      {/* End of list message */}
      {!hasMore && concerts.length > 0 && (
        <p className="concert-list-infinite__end">No more concerts to load</p>
      )}

      {/* Empty state */}
      {concerts.length === 0 && !loadingMore && (
        <p className="concert-list-infinite__empty">No concerts found</p>
      )}
    </div>
  )
}

export default ConcertListInfinite
