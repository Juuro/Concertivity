# Contract: GET /api/user/export

Query: `format` = `json` (default) | `csv`.

| Status | When |
|---|---|
| 200 | Success; attachment download |
| 400 | `{ "error": "Invalid format. Use json or csv." }` |
| 401 | No session: `{ "error": "Unauthorized" }` |
| 404 | Session user missing: `{ "error": "User not found" }` (single check) |
| 500 | `{ "error": "Failed to export data" }` |

## 200 JSON body

```jsonc
{
  "exportedAt": "ISO-8601",
  "user": {
    "id", "email", "name", "username", "isPublic", "currency",
    "hideLocationPublic", "hideCostPublic", "paddleCustomerId",
    "createdAt", "updatedAt",
    "emailVerified": true,                 // new
    "includeUserIdInErrorReports": true,   // new
    "role": "user",                        // new
    "lifetimeInvited": false               // new
  },
  "subscription": { /* unchanged */ },
  "recentBillingEvents": [                 // renamed from paddleWebhookSample
    { "id", "eventType", "createdAt", "payload": { /* redacted */ } }
  ],
  "feedback": [                            // new, newest first, [] when none
    { "id", "category", "message", "createdAt": "ISO-8601", "pagePath": null, "userAgent": null }
  ],
  "concerts": [ /* unchanged */ ]
}
```

## 200 CSV body

Unchanged: concert rows only, same columns.

Breaking: `paddleWebhookSample` removed from JSON.
