# Research

## Validation helper
- **Decision**: `src/lib/validations/request.ts` with helpers that return either typed data or a ready 400 response.
- **Rationale**: About 29 handlers need the same parse and error steps.
- **Alternatives**: Inline `safeParse` per route (repetition); a handler wrapper (would hide the auth and rate-limit order).

## Error text
- **Decision**: `"<field>: <reason>"` from the first issue. Never echo the submitted value. Existing messages that clients or tests rely on stay.
- **Rationale**: `BandEditForm` and the admin screens show `error` to the user.
- **Alternatives**: A fixed "Invalid payload" (not helpful in forms).

## Unreadable and empty bodies
- **Decision**: Read the body as text. Unreadable JSON or a non-object is 400. An empty body counts as `{}` only for ban and single enrich; everywhere else it is 400.
- **Rationale**: `request.json().catch(() => ({}))` turns broken input into "permanent ban" or "delete all".

## Ban expiry
- **Decision**: `z.iso.datetime({ local: true, offset: true })`, then require a future time. The form sends `new Date(value).toISOString()`.
- **Rationale**: Checked with the installed Zod: accepts `2027-01-01T10:00` (form today), `Z` and `+01:00`; refuses `2027-02-31T10:00`, a date without time, and empty text.
- **Alternatives**: `z.coerce.date()` (rolls impossible dates over and accepts numbers).

## Paging
- **Decision**: Lenient. Missing or unreadable gives the default; page size is clamped to 1..max; start position to 0..1,000,000,000.
- **Rationale**: Matches `GET /api/concerts` and band search. The upper bound on start position stops huge numbers from failing in the database.

## Username length
- **Decision**: Over 50 characters is refused unless it equals the stored username, read from the database.
- **Rationale**: Spec clarification; saved longer names must not block saving other settings.

## Unknown fields
- **Decision**: Ignored (Zod object default).
- **Rationale**: Same as today, and safe because handlers use only parsed fields.

## Path values
- **Decision**: Ids at most 64, slugs at most 400. A bad one gets that route's "not found" answer (404).
- **Rationale**: Same as `GET /api/concerts/[id]`.
- **Note**: A 200-character name with letters like `ö` gives a 400-character slug, so slugs are capped at 400, on create and on read. Band links are capped at 2048.
