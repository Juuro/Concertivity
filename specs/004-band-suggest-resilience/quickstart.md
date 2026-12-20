# Quickstart: Validation

Prereqs: `yarn install`; `ENABLE_EXTERNAL_BAND_SUGGEST=true`, `ENABLE_MUSICBRAINZ=true`.

1. `yarn test src/utils/__tests__/musicbrainz.test.ts src/utils/__tests__/lastfm.test.ts src/lib/__tests__/bandSearchMerge.test.ts src/components/BandAutocomplete` passes.
2. `yarn lint` and `yarn build` pass.
3. Manual (check no dev server is already running first): with MusicBrainz blocked (e.g. invalid host in dev env), type "metallica" on `/concerts/new`: dropdown shows "Suggestions temporarily unavailable" (and local matches if any), never "No bands found." after about 2s.
4. Restore access, type the same query: real suggestions appear immediately (no stale empty result).
5. Type a nonsense string with healthy sources: "No bands found."
6. Keyboard: Arrow/Enter/Escape and Enter-to-create still work with the notice visible.

Contract: [contracts/band-search-response.md](./contracts/band-search-response.md).
