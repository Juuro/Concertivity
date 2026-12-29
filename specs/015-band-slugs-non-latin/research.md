# Research

## Which names get a hash
- **Decision**: Bring the name into one form first: NFC, keyboard punctuation (`toKeyboardPunctuation`), trimmed, lowercase. If a letter (`\p{L}`) in that form gives an empty result from `slugify` on its own, or the whole slug is empty, add a hash.
- **Rationale**: Asking `slugify` itself covers every script and every unmapped Latin letter, and cannot drift from its letter table. Punctuation has to be replaced first, because the apostrophe ʼ (U+02BC) counts as a letter in Unicode. Lowercasing first makes Ÿ and ẞ behave like ÿ and ß; only the lowercase forms are mapped.
- **Effect on current slugs**: Changes only for names whose current slug depends on composition or on such a capital. FR-003 requires this. Stored bands keep their slug.
- **Known limit**: Combining marks are not letters. "Spin̈al" has no composed form and keeps `spin-al`.
- **Alternatives**: Checking for non-Latin letters (the draft; misses ő and ű); extending the letter table (changes city slugs, out of scope); romanising (out of scope).

## Hash
- **Decision**: SHA-256 of the normalised name, first 12 hex digits, after the readable part or `band`. The readable part is cut to fit 400 characters.
- **Rationale**: Deterministic and already in the draft. 48 bits make an accidental collision negligible, and the unique column would refuse one instead of mixing bands.

## Usual slug held by another band
- **Decision**: Each name has an ordered list of slugs: the usual one, the one with a hash, and one with a hash of the name plus a suffix. A new band takes the first free one. For names that lose letters, the first two are the same. For all others, the hash is made from the usual slug, so that 44 and +44 stay one band. If the band itself was added since the lookup, its own slug is returned, so that the unique column refuses a second one.
- **Rationale**: FR-009. The third covers a hashed slug held by a band that an admin has renamed. A fixed list keeps the result repeatable, unlike a random suffix.
- **Alternatives**: Counting up (`a-2`): needs a loop of queries and depends on order.

## Matching rule
- **Decision**: A band belongs to a name if the names are equal under `isSameArtistName`, or if the band holds one of the name's slugs and its own name does not need a hash (it loses no letters and does not give an empty slug). A band with an equal name wins over one that matches only by slug.
- **Rationale**: Keeps AC/DC and AC DC together, as today, and never hands out A東京 for "A", or !!! stored as `chk-chk-chk` for "Chk Chk Chk".
- **Known limit**: A renamed band whose name needs no hash still matches its old slug, as today (spec assumption).

## Name lookup
- **Decision**: First load the bands that hold one of the name's slugs or its plain `slugify` slug. If none has an equal name, run one raw query that applies the same normalisation in PostgreSQL (`normalize`, `replace`/`translate`, `btrim`, `lower`), oldest first. `isSameArtistName` confirms the result in code.
- **Rationale**: Prisma filters cannot normalise a column, so Tőke’s stored with ’ would not be found by '. Comparing with `=` also avoids the wildcard problem of `ILIKE`. Most repeat lookups end after the first, indexed query.
- **Cost**: A scan of the band table when no band of that name holds an expected slug, which is mostly when a band is about to be created. That is rare and rate limited, and the band search already scans the table with `ILIKE`.
- **Alternatives**: A stored, indexed name key (schema change and backfill; reconsider if the table grows large); an expression index (exists only in SQL; the venue trigram index had to be restored by later migrations twice). The plan records the missing index under Complexity Tracking.
- **Risk**: The rule exists in code and in SQL. A comment in both places names the other, and the quickstart checks them against each other. `lower()` depends on the database locale and treats İ unlike JavaScript, so the database lowercases both sides. With a locale that knows only ASCII, a different spelling in capitals (АРИЯ) would not find a band with an unrelated slug; the same spelling still would.

## Same name added twice at once
- **Decision**: On a unique violation (`P2002`), `getOrCreateBand` looks the name up again and returns that band. It rethrows if there is none. The route does the same lookup and answers 409.
- **Rationale**: Both requests derive the same slug, so the database refuses the second. `getOrCreateBand` runs outside a transaction, so a second query is possible.

## Caller-chosen slug
- **Decision**: The name check runs in this case too. A band with an equal name gives 409 with that band. A slug match alone is ignored before the insert; a taken slug is then refused by the database.
- **Rationale**: FR-006 and FR-010. The draft would store a duplicate.

## Marks in the AI search
- **Decision**: `markAlreadyAdded` loads the user's concerts in the date range with name and slug of the headliners, and applies the matching rule in code.
- **Rationale**: A band filter in the query would have to repeat the normalisation. The rows are limited to one user and the date range, with few fields each. A wide range, such as several decades, loads all of the user's concerts in it.

## Migration
- **Decision**: Keep the draft: `band-` plus a random UUID for a row with an empty slug.
- **Rationale**: SQL cannot easily repeat the hash, and the band is found by name (FR-008). Without such a row, nothing changes. `updatedAt` stays as it is.
- **After the release**: If the migration runs before the new version is live, the old one can still store an empty slug in between. The statement is safe to run again, so production is checked once afterwards.
