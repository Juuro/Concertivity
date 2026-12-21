# Implementation Plan: Complete User Data Export

**Branch**: `005-complete-user-data-export` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

## Summary

Extend `GET /api/user/export` (JSON only) so it returns the user's own `AppFeedback` entries (user-visible fields only) and four more profile fields (`emailVerified`, `includeUserIdInErrorReports`, `role`, `lifetimeInvited`). Rename `paddleWebhookSample` to `recentBillingEvents`, drop the duplicated `!user` block, add the missing route tests, and add a `userId` index on `app_feedback` so the new per-user lookup is not a table scan.

## Technical Context

**Language/Version**: TypeScript (strict), Node.js 22
**Primary Dependencies**: Next.js App Router route handler, Prisma, Zod, Better Auth
**Storage**: PostgreSQL via Prisma; one additive index migration
**Testing**: Vitest, mocked `auth`, `prisma`, `@/lib/paddle/gdpr` (pattern of `app/api/paddle/checkout/route.test.ts`)
**Target Platform**: Vercel serverless
**Project Type**: Web application (single Next.js project)
**Performance Goals**: No visible change; one extra indexed query per export
**Constraints**: Session required; every read `userId`-scoped; CSV unchanged
**Scale/Scope**: 1 route file, 1 test file (new), 1 Prisma migration, optional 1-sentence privacy-page edit

## Impact Statement

- **Security/privacy**: Export is a read of the caller's own data. New data: free-text feedback. Selected via explicit `select` allow-list so triage columns can never leak by schema growth. Response is `Content-Disposition: attachment` as today.
- **Data model**: no column changes. One index `AppFeedback(userId)` (additive, backward compatible, safe to deploy before code).
- **Concurrency/caching**: none. Route stays dynamic, no cache.
- **External APIs**: none new. Existing Paddle subscription lookup unchanged.
- **Breaking change**: JSON key `paddleWebhookSample` removed. No in-repo consumer (grep: only the route). Users only download the file.

## Constitution Check

| Principle | Status |
|---|---|
| I Security/privacy | Pass. Session check kept; all queries `where: { userId }`; allow-list `select` on feedback; Account/Session still excluded; no new third party. |
| II Data integrity | Pass. Index added for the new filter (rule: filter columns on growing tables indexed). Migration via Prisma, additive. Feedback list is intentionally unbounded: a data-subject export must be complete, and per-user volume is tiny (form submissions). Existing concert query is likewise unbounded. |
| III Type-safe, server-first | Pass. Response shape change: only consumer is the download, no code consumer. Query validated by existing Zod schema. |
| IV Accessible UI | N/A, no UI change. |
| V Stateless | Pass. No module state. |
| VI External APIs | N/A, unchanged. |
| VII Tested | Pass. New `route.test.ts` covers all spec cases. |

Post-design re-check: unchanged, pass.

## Project Structure

```text
specs/005-complete-user-data-export/
├── plan.md  research.md  data-model.md  quickstart.md
└── contracts/export-json.md

app/api/user/export/route.ts            (modify)
app/api/user/export/route.test.ts       (new)
prisma/schema.prisma                    (add @@index([userId]) on AppFeedback)
prisma/migrations/<ts>_add_app_feedback_user_id_index/migration.sql (new)
app/privacy/page.tsx                    (optional wording, see research R5)
```

**Structure Decision**: single Next.js project; no new modules. Feedback mapping stays inline in the route (one call site; extracting would be a shallow module).

## Design Decisions

1. **Allow-list select** for feedback: `id, category, message, createdAt, pagePath, userAgent`, ordered `createdAt desc`. Never `include` the whole row.
2. **Dates as ISO strings**, same as `concerts[].date` and `exportedAt`. Profile `createdAt`/`updatedAt` serialise via `JSON.stringify` as today.
3. **Profile fields via the existing `select`**: add four booleans/strings; `user` object stays flat.
4. **Key rename** `paddleWebhookSample` → `recentBillingEvents`; inner shape unchanged (`id, eventType, createdAt, payload` redacted).
5. **Remove duplicate `!user`** block; keep one 404.
6. **Feedback queried only for JSON path?** Query after the `format` check so CSV does not pay for it (CSV ignores it). Concerts query is still needed for both.
7. **`feedback` always present** as an array (empty when none).
8. **Update the JSDoc** on `exportData` to list the new fields (it currently misdescribes excluded fields).
