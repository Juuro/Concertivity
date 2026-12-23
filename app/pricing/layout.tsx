import type { Metadata } from "next"
import type { ReactNode } from "react"
import { siteUrl } from "@/utils/seo"

export const metadata: Metadata = {
  title: "Pricing",
  description: "Superfan subscription plans for Concertivity.",
  alternates: { canonical: `${siteUrl}/pricing` },
}

export default function PricingLayout({ children }: { children: ReactNode }) {
  return children
}
