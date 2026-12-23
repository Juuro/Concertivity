# Data Model

No schema change and no migration. Stored values are not cleaned up.

## Input limits by field

| Field | Rule |
|-------|------|
| Band name | trimmed, 1 to 200 |
| Band website, Last.fm link | http(s); empty or null means none |
| Band image link (edit) | existing rule |
| Band genres | at most 20, each trimmed, 1 to 50 |
| Band biography | at most 5000 |
| Band slug from caller | `^[a-z0-9]+(-[a-z0-9]+)*$` |
| Username | `^[a-z0-9-]+$`, at most 50 (stored longer name allowed unchanged); empty means none |
| Currency | existing supported list |
| Profile switches | boolean |
| Ban reason | text, shortened to 500; empty or null means none |
| Ban expiry | absent, null, or future ISO date-time |
| Record id | 1 to 64 |
| Slug in path or filter | 1 to 400 |
| Band link | at most 2048 |
| Free-text filter or name check | at most 200 |

Every text value also refuses the null character (`\u0000`).

## State change affected

User ban: not banned to banned happens only after the whole request is valid.
