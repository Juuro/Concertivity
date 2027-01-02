# Data Model: Partial Profile Updates Keep Omitted Fields

No schema change and no migration. The request writes these fields of `User`:

| Field | Type | Default for new users | Absent | Present |
|-------|------|-----------------------|--------|---------|
| `username` | text or null, unique | null | unchanged | saved; `null` or `""` removes it |
| `isPublic` | boolean | `false` | unchanged | saved |
| `hideLocationPublic` | boolean | `true` | unchanged | saved |
| `hideCostPublic` | boolean | `true` | unchanged | saved |
| `includeUserIdInErrorReports` | boolean | `true` | unchanged | saved |
| `currency` | text | `EUR` | unchanged | saved; `null` or `""` leaves it unchanged |

Validation stays as defined in `src/lib/validations/profile.ts`. `updatedAt` is set by every successful request, including `{}`.
