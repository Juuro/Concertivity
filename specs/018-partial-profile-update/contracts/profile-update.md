# Contract: `PUT /api/user/profile`

Changes the signed-in user's own profile. Only the fields in the body are changed.

## Request

A JSON object. All fields are optional; `{}` is valid.

| Field | Accepted | Absent |
|-------|----------|--------|
| `username` | lowercase letters, digits and hyphens, at most 50 characters (a longer name that is already saved stays valid); `null` or `""` removes it | unchanged |
| `currency` | `EUR`, `USD`, `GBP`, `SEK`, `NOK`, `DKK`, `CHF`, `PLN`, `CZK`, `HUF`; `null` or `""` leaves it unchanged | unchanged |
| `isPublic`, `hideLocationPublic`, `hideCostPublic`, `includeUserIdInErrorReports` | `true` or `false` | unchanged |

## Answers

| Status | When | Body |
|--------|------|------|
| 200 | saved, or nothing to change | `id`, `email`, `name`, `username`, `isPublic`, `currency`, `hideLocationPublic`, `hideCostPublic`, `includeUserIdInErrorReports` |
| 400 | invalid input; nothing is changed | `{ "error": "..." }` |
| 401 | not signed in | as before |
| 403 | banned | as before |
| 409 | username taken by another user; nothing is changed | `{ "error": "Username is already taken" }` |
| 429 | over the request limit | as before |
| 500 | the update failed | `{ "error": "Failed to update profile" }` |
