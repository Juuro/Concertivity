# Contract: `GET /api/concerts`

Only the privacy-relevant behaviour changes. Pagination params (`cursor`, `limit`, `direction`) and filters (`bandSlug`, `year`, `city`) are unchanged.

## Target selection

| Params | Target user | Session |
|---|---|---|
| `userOnly=true` | session user | required, else `401 {"error":"Unauthorized"}` |
| `username=<u>` | user with that username | optional |
| `userId=<id>` (no `username`, no `userOnly`) | user with that id | optional |
| none of the above | none (shared concerts, no attendance) | not read |

Precedence: `userOnly` > `username` > `userId`. Lower-precedence params are ignored.

## Responses

| Status | When | Body |
|---|---|---|
| 200 | Target found and viewer is owner, or target is public | `PaginatedConcerts` |
| 400 | `username`/`userId` malformed (empty, too long) | `{"error":"Invalid parameters"}` |
| 400 | No target (`userOnly`, `username` or `userId`), so no unscoped listing | `{"error":"A target user is required"}` |
| 401 | `userOnly=true` without session | `{"error":"Unauthorized"}` |
| 404 | Target missing **or** non-public, viewer is not the owner | `{"error":"User not found or not public"}`, identical for both |

## 200 body by viewer

| Field | Owner | Other viewer |
|---|---|---|
| `attendance.notes` | value | `null` |
| `attendance.cost` and top-level `cost` | value | `null` if target `hideCostPublic`, else value |
| `venue`, `city`, `fields.geocoderAddressFields` | value | blanked if target `hideLocationPublic` |
| `date` (future concerts) | value | `""` if target `hideLocationPublic` |

Blanked values keep today's representation: `venue: null`, `city: {lat:0, lon:0}`, `geocoderAddressFields: {_normalized_city: ""}`.

## Compatibility

Response shape is unchanged. The only differences are `attendance.cost` now being nulled when `hideCostPublic` is on, `attendance.notes` being null for non-owners, `?userId=` getting the same stripping as `?username=`, a 404 where `?userId=` for a non-public or missing user used to return an empty list, a `400` for malformed `username`/`userId`, a `400` when no target user is given (the unscoped listing exposed non-public users' concerts and had no consumers), and `limit` now clamped to 1–100 (default 20).
