# Data Model: Public Profile Privacy in Concert List API

No database or schema changes. No migration.

## Inputs (existing)

| Entity | Fields used | Notes |
|---|---|---|
| `User` | `id`, `isPublic`, `hideLocationPublic`, `hideCostPublic` | Decides what a non-owner may see |
| `UserConcert` (attendance) | `id`, `userId`, `cost`, `notes` | Personal data of the attendee |
| Session user | `id` | Compared with the target `User.id` to decide ownership |

## Derived concepts

**Viewer role** (per request, for a username or userId target)
- `owner`: `session.user.id === target.id`. Full data. May view a non-public profile.
- `other`: everyone else, including unauthenticated visitors. Receives the projection.

**Privacy projection** (`TransformedConcert` → `TransformedConcert`, for `other` only)

| Field | Condition | Result |
|---|---|---|
| `attendance.notes` | always | `null` |
| `attendance.cost` | `hideCostPublic` | `null` |
| `cost` (deprecated) | `hideCostPublic` | `null` |
| `venue` | `hideLocationPublic` | `null` |
| `city.lat`, `city.lon` | `hideLocationPublic` | `0` |
| `fields.geocoderAddressFields` | `hideLocationPublic` | `{ _normalized_city: "" }` |
| `date` | `hideLocationPublic` and date is in the future | `""` |

Everything else, including bands, festival, `attendeeCount` and `attendance.id`/`userId`, is unchanged. The projection is pure and does not mutate its input.

## Validation rules

- `username`, `userId`: optional, trimmed, non-empty, bounded length.
- Target precedence: `userOnly` > `username` > `userId`.
