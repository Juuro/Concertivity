# Contract: `DELETE /api/user/account`

The request and all answers stay the same. Only the effect on concerts is new.

Checks run in the order of this table. The first match is the answer.

| Case | Status | Body | User and concerts | Concert caches |
|---|---|---|---|---|
| Signed out | 401 | unchanged | kept | not refreshed |
| Active ban | 403 | unchanged | kept | not refreshed |
| Over the rate limit (`mutation`, per user) | 429 | unchanged | kept | not refreshed |
| Paddle refuses to cancel | 502 | `{ "error": "Your subscription could not be cancelled right now, so your account was not deleted. Please try again shortly." }` | kept | not refreshed |
| Any other failure during Paddle erasure | 500 | `{ "error": "Failed to delete account. Please try again." }` | kept | not refreshed |
| Deleting the concerts, clearing a price or deleting the user fails | 500 | same as above | kept | not refreshed |
| Success, even if the sign-out fails | 200 | `{ "message": "Your account and all associated data have been deleted." }` | deleted as in [data-model.md](../data-model.md) | refreshed |
