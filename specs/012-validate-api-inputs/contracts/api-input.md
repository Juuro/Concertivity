# Contract: API input

## Common

- Refused input: `400 { "error": "<field>: <reason>" }`. Nothing is written or started. Existing messages that are kept (band link URLs, name checks) have no field prefix.
- Any text containing a null character is refused.
- Bad path value: the route's existing 404 answer.
- 401, 403 and 429 are checked first and do not change. Success responses do not change.
- Unknown extra fields are ignored.

## Writes

Every id list holds 1 to 100 ids.

| Route | Input |
|-------|-------|
| `POST /api/bands` | `name` required; `slug`, `websiteUrl`, `lastfmUrl`, `genres`, `bio` optional or null |
| `PUT /api/bands/[slug]` | `name`, `websiteUrl`, `imageUrl` optional |
| `PUT /api/user/profile` | `username`, `currency`, `isPublic`, `hideLocationPublic`, `hideCostPublic`, `includeUserIdInErrorReports`; an absent field stays unchanged (spec 018) |
| `POST /api/admin/users/[id]/ban` | `reason`, `expiresAt` optional or null; empty body allowed |
| `DELETE /api/admin/festivals/orphans` | `festivalIds`: non-empty list of ids, required |
| `DELETE /api/bands/orphans` | query `dryRun`: absent, `true` or `false` |
| `DELETE /api/admin/bands/[id]` | query `force`: absent, `true` or `false` |
| `POST /api/admin/bands/merge` | `sourceId`, `targetId`: ids, must differ (existing) |
| `POST /api/admin/bands/bulk-enrich` | `bandIds`: non-empty id list (first 10 used); `imageOnly` boolean |
| `POST /api/admin/concerts/bulk-geocode` | `concertIds`: non-empty id list (first 5 used) |
| `POST /api/admin/bands/[id]/enrich` | `imageOnly` boolean; empty body allowed |

## Paging (lenient: default when unreadable, clamped to range)

| Route | `limit` default / max | `offset` |
|-------|----------------------|----------|
| `GET /api/concerts` | 20 / 100 | none |
| `GET /api/festivals/search` | 10 / 50 | none |
| `GET /api/admin/users` | 50 / 100 | yes |
| `GET /api/admin/activity` | 20 / 100 | yes |
| `GET /api/bands/orphans` | 50 / 100 | yes |
| `GET /api/admin/festivals/orphans` | 50 / 100 | yes |
| `GET /api/admin/concerts/missing-city` | 50 / 100 | yes |
| `GET /api/admin/bands/missing-lastfm` | 50 / 100 | yes |
| `GET /api/admin/bands/missing-images` | 50 / 100 | yes |
| `GET /api/admin/bands/enrichment-failed` | 50 / 100 | yes |
| `GET /api/admin/bands/duplicates` | 20 / 50 | none |

## Other query values

| Route | Input |
|-------|-------|
| `GET /api/concerts` | `direction` `forward`/`backward`; `year` four digits; `cursor` 1 to 64; `bandSlug` at most 400, `city` at most 200. An empty value counts as absent for `direction`, `year`, `bandSlug`, `city`; an empty `cursor` is refused |
| `GET /api/festivals/search` | `q` trimmed, shortened to 100; under 2 characters returns `[]` |
| `GET /api/admin/bands/duplicates` | `threshold` 0 to 1; unreadable gives 0.75, out of range is refused |
| `GET /api/admin/activity` | `action`, `targetType` at most 200 |
| `GET /api/admin/users` | unknown `filter` stays `all` |
| `GET /api/bands/validate`, `GET /api/festivals/validate` | `name` 2 to 200 after trimming |

## Path values only

`GET /api/bands/[slug]/enrich`, `DELETE /api/admin/users/[id]/ban`, `POST /api/admin/users/[id]/resend-verification`, `POST /api/admin/concerts/[id]/geocode`, `/api/admin/feedback/[id]` (all methods, including `github` and `github/sync`), plus the path values of the routes above.

`PUT` and `DELETE /api/concerts/[id]` belong to #473 and are not touched.

## Client change

`UserManagement.tsx` sends `expiresAt` as an ISO string with time zone.
