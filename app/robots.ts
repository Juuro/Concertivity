import type { MetadataRoute } from "next"

import { siteUrl } from "@/utils/seo"

const allow = [
  "/",
  "/pricing",
  "/imprint",
  "/privacy",
  "/terms",
  "/revocation",
  "/login",
]

// /band, /city and /year are not listed: their pages carry noindex, which a
// crawler can only read if it may fetch them.
const disallow = [
  "/api/",
  "/concerts/",
  "/settings",
  "/map",
  "/monitoring",
  "/admin",
]

// noindex does not stop AI crawlers, so they are kept away from user profiles.
const aiCrawlers = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-SearchBot",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "PerplexityBot",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "Diffbot",
  "cohere-ai",
  "anthropic-ai",
]

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      // Search engines must reach /u/ to see its noindex.
      { userAgent: "*", allow: [...allow, "/u/"], disallow },
      // A named group replaces "*", so it repeats the shared rules.
      { userAgent: aiCrawlers, allow, disallow: [...disallow, "/u/"] },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  }
}
