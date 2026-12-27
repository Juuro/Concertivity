# Research

Facts were checked on 2026-12-26 against the code on `origin/main` and the live Wikidata service.

## Reading genres from Wikidata
- **Decision**: Read property `P136` of the band's entry, then load the names of those genre entries in one more request (up to 50 per request). Drop claims ranked `deprecated`, put `preferred` before `normal`, keep the listed order otherwise. Skip claims without a value and genres without a name. Remove duplicates ignoring case, then take the first 5.
- **Rationale**: Claims hold only entry ids (`Q3071`), not names. Filtering before the cut means an unnamed or duplicate genre does not use up one of the 5 places.
- **Alternatives**: The SPARQL query service (separate limits, slower); a fixed id-to-name table (goes stale).

## Genre names in English
- **Decision**: Request names with `languages=en&languagefallback=1`.
- **Rationale**: Wikidata moves names that are the same in many languages to a "multilingual" label. "punk rock" (`Q3071`) has no plain English label: with `languages=en` alone it comes back empty, with the fallback it is "punk rock". Without this, Die Ärzte would lose a genre.
- **Alternatives**: `languages=en|mul` (works, but the choice has to be coded by hand).

## Fewer MusicBrainz requests, not more
- **Decision**: Remember the resolved artist (matched name, Wikidata id, homepage) for 10 minutes per instance, including "no such artist". Image, website and genre lookups share it. Move the guard, cooldown, retry and request-slot code, which exists twice today, into one internal runner used by all three.
- **Rationale**: Image and website each search and look up the artist today: 4 MusicBrainz requests per band. A third copy would make it 6. The request slot already runs lookups one after the other, so the second and third find the remembered artist: 2 requests in total.
- **Limits**: The memory is an optimisation only; a miss just repeats the lookup. It expires and is capped at 500 entries. Failures are not remembered. Image and website keep their own caches and results.
- **Errors by service**: Only a MusicBrainz 503 starts the MusicBrainz cooldown for genre lookups. A Wikidata error ends the genre lookup with no genres. The image lookup keeps its present behaviour, where a Wikidata or Commons 503 also starts the cooldown.
- **Changed after the live checks**: A 503 is now retried once after 2 seconds inside the request slot, and only a second one starts the 2-minute cooldown. Before, the first 503 started the cooldown and the retry after 15 seconds always fell into it.
- **Name check**: It takes its turn in the same request slot, keeps the one-second distance and repeats once after a 503. It neither starts the cooldown nor obeys it, because it answers a single user who is waiting; a failure still means "not found". It waits at most 5 seconds for the slot, which image lookups can hold much longer. With `ENABLE_MUSICBRAINZ` off, it sends no request and the route answers 503, so the form adds the band without a false "not found" warning.
- **Response checks**: Every artist, Wikidata and Commons response is validated with Zod, and reading its body is limited to 10 seconds. A stalled body counts as a network error: it is retried and not remembered as a miss.
- **Alternatives**: One combined "fetch everything" function (changes how image and website fail together); copying the 150 lines a third time.

## Name match for genres
- **Decision**: Compare the trimmed names, ignoring case and the style of punctuation marks. Only the genre lookup insists on an equal name.
- **Rationale**: MusicBrainz writes typographic marks ("Guns N’ Roses", "blink‐182"), people type ' and -. The search already returns the matched name, and FR-006a keeps the best hit for images and websites.
- **Query syntax**: Names are escaped for Lucene in the artist search, or "AC/DC" would be read as an expression.

## Never overwriting genres
- **Decision**: Write genres in their own conditional update (`updateMany` with "this band and no genres"), apart from the image and website update.
- **Rationale**: The database decides, so a second enrichment running at the same time cannot overwrite. Read-then-write could.

## What "no genres" means in the database
- **Decision**: One shared filter for list, count and conditional update: empty list **or** null.
- **Rationale**: The column allows null, has no default, and Prisma's `isEmpty` does not match null. `getOrCreateBand` creates bands without setting genres. The local database has no null rows, but production was not checked. The combined filter was run against the local database and works.
- **Alternatives**: `isEmpty` alone (could hide bands from the list and never fill them); a migration that adds a default (not needed for this feature).

## Keeping deprecated columns out of reads
- **Decision**: Set Prisma's global `omit` for `Band.lastfmUrl` and `Band.bio` in `src/lib/prisma.ts`, for both the Accelerate and the direct client. Mark both columns deprecated in the schema.
- **Rationale**: About 20 queries load whole bands (`include: { band: true }`). One setting covers them all, including future ones, and removes the fields from the result types.
- **Consequence**: Helper types that use the generated `Band` type need `Omit<Band, "lastfmUrl" | "bio">`.
- **Alternatives**: A `select` in every query (easy to miss one); renaming the columns (needs a migration, out of scope).

## Response shape
- **Decision**: Replace `lastfm: { url, genres, bio }` with a top-level `genres: string[]` on bands. Drop it without replacement from the bands inside concerts.
- **Rationale**: Only the band page reads it. No other consumer exists in the repository. This also fixes genres being hidden without a Last.fm link.

## One enrichment path
- **Decision**: `GET /api/bands/[slug]/enrich` calls the shared enrichment instead of its own copy. The shared code gets an inner function that throws; the background version keeps catching and logging, the route keeps answering 500 on error.
- **Rationale**: The route's copy is the one that clears genres when nothing is found. Two copies would need the no-overwrite rule twice.

## Finishing enrichment after the response
- **Decision**: Start enrichment of new bands through `after()`.
- **Rationale**: Vercel can pause a function once it has answered, which would cut off an unawaited call. The band page's later refresh is image-only, so lost genres would not be fetched again.

## Validating Wikidata responses
- **Decision**: Check the two new responses with Zod and limit the time for reading the body, reusing `readJsonWithTimeout`. Send the existing `User-Agent`. Any failure is logged without user data and counts as "no genres".
- **Rationale**: Constitution I and VI. A failed genre lookup must not block image or website (FR-007).

## Switches
- **Decision**: Genres follow `ENABLE_MUSICBRAINZ`, like image and website. No new switch.
- **Rationale**: The path starts at MusicBrainz. No user data is sent and there is no cost.

## Browser security policy
- **Decision**: No change to `proxy.ts`.
- **Rationale**: It names neither Last.fm nor Wikidata, and all calls run on the server. The `upload.wikimedia.org` image entry stays. `thumb.wikimedia.org` was added next to it, because Wikimedia now serves thumbnails from there.

## Licences
- Wikidata's structured data is CC0. MusicBrainz artist names, ids and links are CC0; its tags and genre associations are CC BY-NC-SA 3.0 and are not used ([MusicBrainz Database](https://musicbrainz.org/doc/MusicBrainz_Database)).
- The MusicBrainz API is free for [non-commercial use only](https://musicbrainz.org/doc/MusicBrainz_API). This is an open question for the owner, outside this feature. The ADR records it.
