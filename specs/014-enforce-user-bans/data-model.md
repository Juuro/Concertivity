# Data Model

No new tables or columns.

## Session
- New indexes on `userId` and `impersonatedBy`.
- All rows of a user are deleted when that user is banned, also those that name them in `impersonatedBy`.
- A migration does the same once for users who are already banned.

## User (ban fields)

| State | `banned` | `banExpires` |
|-------|----------|--------------|
| Not banned | `false` | any |
| Banned permanently | `true` | `null` |
| Banned until a date | `true` | in the future |
| Expired, counts as not banned | `true` | in the past |

Transitions:
- Not banned or expired → banned: admin ban. Sets the fields, deletes sessions and writes the activity record in one transaction.
- Banned → not banned: admin unban.
- Expired → not banned: next ban check, or the cleanup when the admin page loads. Only applies if the ban is still expired at the time of the update.

## Subscription
Read only in this feature. Uses `status` and `paddleSubscriptionId`. Paddle's webhook writes the result of a cancellation.

What a ban does, using the current data at Paddle:

| Subscription | Permanent ban | Temporary ban |
|--------------|---------------|---------------|
| None, cancelled, or lifetime | nothing | nothing |
| Already set to cancel, not past due | nothing | nothing |
| Active or trialing | cancel at period end | cancel at period end if the next charge is before or at the ban's end, or unknown |
| Past due | cancel immediately | cancel immediately |
| Paused | cancel immediately | cancel immediately if set to resume before or at the ban's end, otherwise nothing |

## AdminActivity
New action `user_ban_subscription_cancel_failed`, target type `user`, target id = banned user. Details: `userName`, `paddleSubscriptionId`.
