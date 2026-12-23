import type { Metadata } from "next"

const DEFAULT_SITE_URL = "https://concertivity.app"

/** Origin of the public site: no trailing slash, scheme always present. */
export function normalizeSiteUrl(value: string | undefined): string {
  const trimmed = value?.trim()
  if (!trimmed) return DEFAULT_SITE_URL

  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`

  try {
    return new URL(withScheme).origin
  } catch {
    return DEFAULT_SITE_URL
  }
}

export const siteUrl = normalizeSiteUrl(process.env.NEXT_PUBLIC_APP_URL)

/** A page-level `openGraph` replaces the root one, so pages spread this in. */
export const baseOpenGraph = {
  type: "website",
  siteName: "Concertivity",
  locale: "en_US",
  images: [
    {
      url: "/og-default.png",
      width: 1200,
      height: 630,
      alt: "Concertivity",
    },
  ],
} satisfies Metadata["openGraph"]
