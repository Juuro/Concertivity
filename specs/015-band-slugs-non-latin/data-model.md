# Data Model

No schema change.

## Band

| Field | Rule |
| --- | --- |
| `name` | 1 to 200 characters. Compared after NFC, keyboard punctuation, trimming and lowercasing. |
| `slug` | Unique, never empty for new bands, at most 400 characters, `^[a-z0-9]+(-[a-z0-9]+)*$`. Set once; renaming does not change it. |

## Slugs of a name

| Order | Slug | Used when |
| --- | --- | --- |
| 1 | `slugify(name)`, or `<readable part or "band">-<hash>` if letters are lost or the slug is empty | usual case |
| 2 | `<readable part or "band">-<hash>` | another band holds 1 |
| 3 | `<readable part or "band">-<hash of name and suffix>` | another band holds 2 |

`<hash>` stands for 12 hex digits. It is made from the full name if letters are lost or the slug is empty, otherwise from the usual slug.

| Name | Usual slug |
| --- | --- |
| Tool | `tool` |
| Motörhead, composed or decomposed | `motoerhead` |
| Guns N' Roses, Guns N’ Roses | `guns-n-roses` |
| AC/DC, AC DC | `ac-dc` |
| Ария, АРИЯ | `band-<hash>`, the same for both |
| !!! | `band-<hash>` |
| A東京, A北京 | `a-<hash>`, different |
| Tőke, Tűke | `t-ke-<hash>`, different |

## Does a band belong to a name?

"Needs a hash" means that the name loses letters or gives an empty slug.

| Names equal | Band holds one of the name's slugs | Band's name needs a hash | Result |
| --- | --- | --- | --- |
| yes | any | any | same band |
| no | yes | no | same band (AC/DC and AC DC) |
| no | yes | yes | different band (A and A東京; Chk Chk Chk and !!! stored as `chk-chk-chk`) |
| no | no | any | different band |

## Migration

| Stored slug | After |
| --- | --- |
| empty (at most one row) | `band-<uuid>` |
| anything else | unchanged |
