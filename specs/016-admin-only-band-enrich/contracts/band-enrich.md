# Contract: `POST /api/bands/[slug]/enrich`

Replaces `GET /api/bands/[slug]/enrich`. For admins only. No request body; a body is ignored.

Checks run in the order of this table. The first match is the answer.

| Case | Status | Body | Activity entry | Enrichment |
|---|---|---|---|---|
| Any method other than `POST` (and the automatic `OPTIONS`) | 405 | empty | no | no |
| Signed out | 401 | `{ "error": "Unauthorized" }` | no | no |
| Active ban | 403 | `{ "error": "Your account has been suspended" }` | no | no |
| Ban status cannot be read | 500 | `{ "error": "Internal server error" }` | no | no |
| Not an admin | 403 | `{ "error": "Forbidden" }` | no | no |
| Over the rate limit (`external-cost`, per user) | 429 | `{ "error": "rate_limited", "retryAfterSeconds": number }` | no | no |
| Invalid slug or unknown band | 404 | `{ "error": "Band not found" }` | no | no |
| Entry cannot be saved | 500 | `{ "error": "Failed to enrich band data" }` | no | no |
| Enrichment fails | 500 | `{ "error": "Failed to enrich band data" }` | yes | started |
| Band deleted or its address changed during the enrichment | 404 | `{ "error": "Band not found" }` | yes | yes |
| Nothing found | 200 | `{ "message": "No enrichment data available" }` | yes | yes |
| Data found | 200 | `{ id, name, slug, url, imageUrl, websiteUrl, genres }` as saved | yes | yes |

The answer is sent after the enrichment has finished. The form of the entry is in [data-model.md](../data-model.md).

## Caller: `RetryEnrichButton`

- Sends `POST` to `/api/bands/<slug>/enrich` without a body.
- 429: shows the existing wait message and does not refresh.
- Any other answer: refreshes the page, as today.
