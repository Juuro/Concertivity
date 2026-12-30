# Contract: `POST /api/bands`

Request, session check, rate limit, validation and success response are unchanged.

| Case | Status | Body |
| --- | --- | --- |
| New name, no slug sent | 201 | the band, with the first free slug of its name |
| New name, free slug sent | 201 | the band, with exactly that slug |
| Name already exists, with or without a slug sent | 409 | `band` is the existing band |
| Name matches a band by slug only (+44 and 44), no slug sent | 409 | `band` is `null` |
| New name, sent slug is taken | 409 | `band` is `null` |
| Same name added at the same moment | 409 | `band` is the band just created, or `null` if it cannot be read |

409 body, as today:

```json
{
  "error": "A band with this name/slug already exists",
  "band": { "id": "…", "name": "…", "slug": "…" }
}
```

An empty or missing slug means "generate one". `band` never has other fields.

**Changed**: A request with its own slug is now refused if the name already exists under another slug.
