# Data Model: GEO Guide Pages

No database change. One static entity in `src/content/guides.ts`.

## Guide

| Field | Meaning | Rule |
|---|---|---|
| `slug` | Address under `/guides/` | Unique; lowercase with hyphens |
| `title` | Page heading and title | Unique |
| `description` | Search and preview text | Unique; about 160 characters at most |
| `answer` | Direct answer shown first | Non-empty; useful without Concertivity |
| `steps` | Sections with heading and paragraphs | At least one; works without Concertivity |
| `product` | How Concertivity helps | Only features live in production |

Slugs: `track-concerts`, `rebuild-concert-history`, `concert-statistics`, `share-concert-history`.

The sitemap and the landing section read this list. `llms.txt` is a static file, so a test keeps it in step.
