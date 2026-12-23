# Research: Complete User Data Export

## R1 — Should `role` and `lifetimeInvited` be exported?
- **Decision**: Yes, with `emailVerified` and `includeUserIdInErrorReports`.
- **Rationale**: Art. 15 covers all personal data relating to the person, whoever set it. Each is an attribute stored against the account. Low sensitivity, no security cost: the user can already see their own role effects, and nothing exposes other users.
- **Alternatives**: Omit admin-set fields (the issue allows it with explanation). Rejected: omission needs a legal justification, inclusion needs none.
- **Not exported, noted for the PR**: `banned`, `banReason`, `banExpires` (also admin-set personal data, but outside the issue's list and out of scope; flag as follow-up), `image` (not in current export; follow-up), `paddleCustomerId` already included.

## R2 — Which feedback fields?
- **Decision**: `id, category, message, createdAt, pagePath, userAgent`.
- **Rationale**: Exactly what the privacy policy says is collected from the user at submission. Triage fields (`triageStatus, priority, ownerUserId, internalNotes, tags, github*, triagedAt, closedAt`) are internal handling data.
- **Risk noted**: `internalNotes` may contain statements about the user and could arguably be personal data. The issue decided to exclude; recorded as an accepted position. Revisit if a data-subject request challenges it.
- **Alternatives**: Include everything except notes/owner (rejected: issue says user-visible only).

## R3 — Key rename
- **Decision**: `recentBillingEvents`.
- **Rationale**: Says what it is (last 10 redacted payment-provider events) and drops the "sample" ambiguity. No in-repo consumer.
- **Alternatives**: Keep the name and document (rejected: issue prefers clearer key).

## R4 — Index on `app_feedback.user_id`
- **Decision**: add `@@index([userId])`.
- **Rationale**: Constitution II requires indexes on filter columns. Existing indexes cover createdAt/status/priority/owner, not userId. Additive migration, deployable ahead of code.
- **Alternatives**: Skip, table is small today (rejected: rule is explicit and cost is trivial).

## R5 — Privacy page wording (FR-011)
- **Finding**: `app/privacy/page.tsx` describes export only generically: Art. 15 "a copy of your data", Art. 20 "structured, machine-readable format". It lists feedback as processed data (lines ~93–107) and says admins process triage fields. No enumerated export contents exist, so nothing becomes false.
- **Decision**: no required change. Optional: one sentence in the Art. 15 bullet stating the settings export includes profile, concerts, subscription and feedback you submitted. Include it to keep wording explicit and verifiable; keep English text style of the page.
- **Alternatives**: leave untouched (acceptable, SC-004 still met by generic wording).

## R6 — Test approach
- **Decision**: Vitest route test mocking `@/lib/auth`, `@/lib/prisma` (own small mock with `user.findUnique`, `userConcert.findMany`, `band.findMany`, `paddleWebhookEvent.findMany`, `appFeedback.findMany`), `@/lib/paddle/gdpr`, `next/headers`, `@sentry/nextjs`.
- **Cross-user leakage check**: mock `appFeedback.findMany` and assert it is called with `where: { userId: <session user> }` and `select` containing no triage keys; plus a fake that filters rows by `where.userId` to prove user B's row is absent from user A's export.
