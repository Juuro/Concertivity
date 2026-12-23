import type { MetadataRoute } from "next"

import { siteUrl } from "@/utils/seo"

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/u/",
          "/pricing",
          "/imprint",
          "/privacy",
          "/terms",
          "/revocation",
          "/login",
        ],
        disallow: [
          "/api/",
          "/band/",
          "/city/",
          "/year/",
          "/concerts/",
          "/settings",
          "/map",
          "/monitoring",
          "/admin",
        ],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  }
}
