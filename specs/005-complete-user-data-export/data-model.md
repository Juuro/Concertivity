# Data Model: Complete User Data Export

No entity or column changes. One index.

## Schema change

`AppFeedback`: add `@@index([userId])` (maps to `app_feedback`). Migration `20261221100000_add_app_feedback_user_id_index`:

```sql
CREATE INDEX "app_feedback_userId_idx" ON "app_feedback"("userId");
```

(Final index name and column name come from `prisma migrate dev`; verify against the generated SQL.)

## Export shape additions

| Export block | Source | New fields |
|---|---|---|
| `user` | `User` | `emailVerified`, `includeUserIdInErrorReports`, `role`, `lifetimeInvited` |
| `feedback[]` | `AppFeedback where userId` | `id`, `category`, `message`, `createdAt` (ISO), `pagePath`, `userAgent` |
| `recentBillingEvents[]` | `PaddleWebhookEvent` (renamed from `paddleWebhookSample`) | none |

Excluded from `feedback[]`: `updatedAt`, `triageStatus`, `priority`, `ownerUserId`, `internalNotes`, `tags`, `github*`, `triagedAt`, `closedAt`.

Validation: format query via existing Zod enum (`json|csv`).
