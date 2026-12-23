# Research

## Attendance check

- **Decision**: one `findUnique` on `id` plus `attendees: { some: { userId } }`.
- **Rationale**: unknown id and non-attendee take the same path and return the same `null`.
- **Alternatives**: load the concert, then check attendance in the handler (reads data the caller may not see; two paths to keep identical).

## Rate limit

- **Decision**: group `mutation`, keyed by user, as in issue #381.
- **Rationale**: `GET /api/user/export` already uses `mutation` keyed by user. The `public-read` group does not fit, because it counts by IP address only.
- **Consequence**: reads share the 60 per minute budget with saves and deletes.
- **Alternatives**: a scoped limit of its own (not asked for; no caller needs it).
