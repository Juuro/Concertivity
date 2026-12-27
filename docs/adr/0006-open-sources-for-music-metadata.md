# 0006. Open sources for music metadata

Status: Accepted
Date: 2026-12-26

## Context

Since December 2026 Last.fm answers lookups only for paying accounts. Band suggestions, part of the name check, genres, biographies and band links depended on it (#439). MusicBrainz and Wikidata were already in use for names, websites and images.

The licences differ. Wikidata's data and MusicBrainz's core data (names, identifiers, links) are CC0. MusicBrainz tags, including which genres an artist has, are CC BY-NC-SA 3.0: non-commercial use only. Concertivity has paid plans.

## Decision

External music metadata comes from free, open sources only: MusicBrainz for band names and websites, Wikidata for genres, Wikimedia Commons for images. MusicBrainz tags and genre associations are not fetched or stored. Last.fm is removed, and biographies are dropped with it.

## Consequences

- Easier: no API key, no paid account, and genres that may be used commercially.
- Harder: small acts often have no Wikidata entry and stay without genres. Admins find them in the "Missing genres" list.
- Accepted: bands have no biography. `Band.lastfmUrl` and `Band.bio` stay in the database as deprecated columns that no query returns, until a later cleanup drops them.
- Accepted: two artists with the same name can be mixed up, because bands are matched by name.
- Open: the MusicBrainz API itself is free for non-commercial use only. Whether Concertivity needs a commercial plan has to be settled before paid plans are switched on.
- Alternatives rejected: a paid Last.fm account (cost and lock-in for data available elsewhere); MusicBrainz tags (licence).
