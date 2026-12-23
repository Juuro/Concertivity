import { Suspense } from "react"
import "../src/styles/layout.scss"
import type { Metadata } from "next"
import { Providers } from "./providers"
import SessionAwareShell from "./SessionAwareShell"
import { baseOpenGraph, siteUrl } from "@/utils/seo"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Concertivity",
    template: "%s | Concertivity",
  },
  description:
    "Track every concert you've ever attended. Discover your top bands, favourite cities, and most active years — all in one place.",
  authors: [{ name: "@juuro" }],
  manifest: "/manifest.webmanifest",
  // No title, description or url here: each page's preview describes itself.
  openGraph: baseOpenGraph,
  twitter: {
    card: "summary_large_image",
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Suspense fallback={null}>
            <SessionAwareShell>{children}</SessionAwareShell>
          </Suspense>
        </Providers>
      </body>
    </html>
  )
}
