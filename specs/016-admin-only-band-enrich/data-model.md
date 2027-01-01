# Data Model: Admin-Only Band Enrichment on the Band Page

No schema change and no migration.

## AdminActivity (existing)

One row for each enrichment that an admin starts from a band page. Same form as in `POST /api/admin/bands/[id]/enrich`.

| Field | Value |
|---|---|
| `userId` | id of the signed-in admin |
| `action` | `"band_enrich"` |
| `targetType` | `"band"` |
| `targetId` | id of the band, not the slug |
| `details` | `{ "bandName": <name of the band>, "imageOnly": false }` |

- Written once, before the enrichment starts, and not changed afterwards.
- Not written for refused requests or unknown bands.
- The activity log in the admin area already shows this action as "Enriched band" with the band's name.

## Band (existing)

The fields that an enrichment writes, and its rules for keeping existing values, do not change.
