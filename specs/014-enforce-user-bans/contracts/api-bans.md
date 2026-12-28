# Contract: Bans on the API

## Helper

```ts
type SessionResult<S> =
  | { ok: true; session: S }
  | { ok: false; response: NextResponse<{ error: string }> }

readActiveSession(headers: Headers): Promise<SessionResult<Session | null>>
requireActiveSession(headers: Headers): Promise<SessionResult<Session>>
```

| Caller | `requireActiveSession` | `readActiveSession` |
|--------|------------------------|---------------------|
| No session | 401 `{ "error": "Unauthorized" }` | ok, `null` |
| Not banned, or ban expired | ok | ok |
| Active ban (user, or impersonating admin) | 403 `{ "error": "Your account has been suspended" }` | same 403 |
| Ban status unreadable | 500 `{ "error": "Internal server error" }` | same 500 |

The 403 never contains the ban reason or end date.

## Routes in scope

**User**
- `POST /api/bands`, `GET /api/bands/[slug]/enrich`
- `POST /api/concerts`, `PUT` and `DELETE /api/concerts/[id]`
- `POST /api/concerts/ai-search`, `POST /api/concerts/from-setlist`
- `POST /api/paddle/checkout`, `POST /api/paddle/subscription/sync`
- `PUT /api/user/profile`, `DELETE /api/user/account`
- `POST /api/feedback` (uses `readActiveSession`)

**Admin**
- `PUT /api/bands/[slug]`, `DELETE /api/bands/orphans`
- `DELETE /api/admin/bands/[id]`, `POST /api/admin/bands/[id]/enrich`, `POST /api/admin/bands/bulk-enrich`, `POST /api/admin/bands/merge`
- `POST /api/admin/concerts/[id]/geocode`, `POST /api/admin/concerts/bulk-geocode`, `POST /api/admin/migrate-shared-concerts`
- `PATCH /api/admin/feedback/[id]`, `POST /api/admin/feedback/[id]/github`, `POST /api/admin/feedback/[id]/github/sync`
- `DELETE /api/admin/festivals/orphans`
- `POST` and `DELETE /api/admin/users/[id]/ban`, `POST /api/admin/users/[id]/resend-verification`, `POST /api/admin/users/cleanup-expired-bans`

Check order: IP limit or feature flag where it already comes first, then session and ban, role, user rate limit, validation, work. Existing answers for non-admins stay, including 401 from the cleanup route.

**Exempt**: `/api/auth/*`, `/api/paddle/webhook`, `/api/cron/*`, `/api/dev/login`.

## `POST /api/admin/users/[id]/ban`

Request unchanged. The success response (200) gains one field:

```json
{
  "success": true,
  "user": { "...": "unchanged" },
  "subscriptionCancellation": "not_needed"
}
```

| Value | Meaning |
|-------|---------|
| `not_needed` | No running subscription, already set to end, or no charge during the ban |
| `scheduled` | Cancelled. Takes effect at the end of the paid period, or at once if it was past due or paused |
| `failed` | Paddle could not be reached or refused. The ban applies |

`400 "User is already banned"` now applies only to an active ban.

`DELETE /api/admin/users/[id]/ban` answers `409 "The ban has changed. Reload and try again."` if the ban was changed while the request ran.

## Admin screen

For `failed`, a second toast appears next to the success toast. It is an error toast that stays until dismissed:

> Cancel the subscription for {name or email} in Paddle. It couldn't be cancelled automatically.

The activity log shows the new action as "Couldn't cancel subscription of banned user".
