import type { MetadataRoute } from "next"

import { GUIDES } from "@/content/guides"
import { siteUrl } from "@/utils/seo"

// User profiles are deliberately not listed: "public" means shareable by link,
// not discoverable through search engines.
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${siteUrl}/pricing`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    ...GUIDES.map((guide) => ({
      url: `${siteUrl}/guides/${guide.slug}`,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    {
      url: `${siteUrl}/imprint`,
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: `${siteUrl}/privacy`,
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: `${siteUrl}/terms`,
      changeFrequency: "yearly",
      priority: 0.2,
    },
    {
      url: `${siteUrl}/revocation`,
      changeFrequency: "yearly",
      priority: 0.2,
    },
  ]
}
