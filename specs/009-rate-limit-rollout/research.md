# Research

## Wiring the sign-in system

- **Decision**: wrap the route's `POST` with `enforceRateLimit()`; switch Better Auth's limiter off for the same paths via `rateLimit.customRules`.
- **Rationale**: same `429` body, address hashing, fallback and flag as every other route.
- **Rejected**: `secondaryStorage` (issue brief) also moves session storage, against FR-006. `rateLimit.customStorage` keeps Better Auth's own `429` body and address handling, against FR-003.

## Path matching

Better Auth 1.7.7 answers `404` for trailing or doubled slashes. The guard normalises both anyway, so a variant is never uncounted.

## Band suggestions (SC-003)

Measured 2026-12-22 in the running app, typing "Rammstein", "Arctic Monkeys" and "Rage Against the Machine" with a 1.5 s pause between them, search answers faked. Counted: requests with a query of 2+ characters. Limit: 20 per minute per account.

| Delay per key | Requests |
|---|---|
| 100-250 ms | 3 |
| 150-400 ms | 23 |
| 250-600 ms | 44 |

**Result: SC-003 is not met** for slower typists (delays often above the 300 ms debounce). Over the limit, suggestions stop silently and the name can still be added by hand. Open decision: raise the limit for this route, lengthen the debounce, or relax SC-003.

**Decision (2026-12-23)**: band search has its own limit, 60 per minute per account (scope `band-search`). All three measured runs (3, 23, 44 requests) fit within it. The measurement was not repeated: the request count does not depend on the limit, and the debounce is unchanged.

## Visual check

Auth messages checked at 390 and 1280 px. The GitHub button's message is centred and unboxed, in `danger`; the e-mail form's keeps its legacy red box. The concert list block was style-checked by placing its markup into the page (too few concerts to page); this found the Retry button unstyled, now fixed.
