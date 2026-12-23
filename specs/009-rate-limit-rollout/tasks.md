# Tasks: Rate limiting rollout

**Input**: `specs/009-rate-limit-rollout/` (plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md)

**Tests**: required (FR-010, constitution VII).

**State**: written after implementation. `[x]` is done in the working tree (not committed); `[ ]` is open.

## Phase 1: Setup

No setup needed: feature 008 provides the helper, groups and flag.

## Phase 2: Foundational

- [x] T001 Add `rateLimitMessage(status, data)` returning the wait-time sentence or null in `src/utils/rateLimitMessage.ts`

## Phase 3: User Story 1 - Sign-in and account e-mails resist abuse (P1) 🎯 MVP

**Goal**: sign-in, sign-up and password reset at 10/min per address; reset request and verification resend at 3/min each.

**Independent test**: 11th sign-in attempt in a minute gets `429`; session checks are unaffected.

- [x] T002 [US1] Define the limited auth paths, `betterAuthCustomRules` and `authLimitFor()` in `src/lib/rate-limit/authRules.ts`
- [x] T003 [US1] Guard `POST` with `enforceRateLimit()` in `app/api/auth/[...all]/route.ts`
- [x] T004 [US1] Set `rateLimit.customRules` to `betterAuthCustomRules` in `src/lib/auth.ts`
- [x] T005 [US1] Test limits, path variants and unlimited paths in `app/api/auth/[...all]/route.test.ts`
- [x] T006 [P] [US1] Show refusals in the six auth components (five forms and `AuthButton.tsx`) in `src/components/Auth/`
- [x] T007 [P] [US1] Test those messages in `src/components/Auth/__tests__/rateLimit.test.tsx`

## Phase 4: User Story 2 - External and public routes are limited (P1)

**Goal**: `external-cost` and `public-read` routes are limited.

**Independent test**: one request over the limit on each route is refused without any database or third-party work.

- [x] T008 [P] [US2] Limit (`external-cost`) `app/api/bands/search/route.ts` (queries of 2+ characters) and `app/api/bands/[slug]/enrich/route.ts`
- [x] T009 [P] [US2] Limit (`public-read`) `app/api/concerts/route.ts` GET, `app/api/festivals/search/route.ts`, `app/api/festivals/validate/route.ts` and `app/api/bands/validate/route.ts`
- [x] T010 [US2] Add served, refused and no-session cases in `app/api/rate-limit-rollout.test.ts`

## Phase 5: User Story 3 - Data-changing actions are limited (P2)

**Goal**: `mutation` routes are limited per account, and screens show the wait.

**Independent test**: a user over the limit changes nothing; a second user on the same address is served.

- [x] T011 [US3] Limit (`mutation`) `app/api/bands/route.ts`, `app/api/bands/[slug]/route.ts`, `app/api/bands/orphans/route.ts` DELETE, `app/api/concerts/route.ts` POST and `app/api/concerts/[id]/route.ts` PUT and DELETE
- [x] T012 [P] [US3] Limit (`mutation`) `app/api/user/profile/route.ts`, `app/api/user/account/route.ts` and `app/api/user/export/route.ts`
- [x] T013 [US3] Add served, refused and no-session cases in `app/api/rate-limit-rollout.test.ts`
- [x] T014 [P] [US3] Show the wait in `src/components/ConcertForm/ConcertForm.tsx`, `src/components/BandEditForm/BandEditForm.tsx` and `app/(protected)/settings/page.tsx`
- [x] T015 [P] [US3] Restore a refused band name through the `restoredSearch` prop in `src/components/BandAutocomplete/BandAutocomplete.tsx`, tested in `src/components/BandAutocomplete/__tests__/restoredSearch.test.tsx`
- [x] T016 [P] [US3] Show an inline wait and Retry button, with no automatic retry, in `src/components/ConcertList/ConcertListInfinite.tsx`, tested in `src/components/ConcertList/__tests__/rateLimit.test.tsx`
- [x] T017 [P] [US3] Test that a `429` `{error:"rate_limited",retryAfterSeconds:60}` on save shows the wait and keeps the typed values in new `src/components/BandEditForm/__tests__/rateLimit.test.tsx`
- [x] T018 [P] [US3] Test the same for save, delete and band creation in new `src/components/ConcertForm/__tests__/rateLimit.test.tsx`; also clear the band-creation error in `ConcertForm.tsx` after a later band is created successfully
- [x] T019 [P] [US3] Test the same for save, export and account deletion in new `app/(protected)/settings/page.test.tsx`

- [x] T027 [US3] Give `client_address_unavailable` a plain-language message in `src/utils/rateLimitMessage.ts`, tested in `src/utils/__tests__/rateLimitMessage.test.ts`

## Phase 6: Polish and cross-cutting

- [x] T020 [P] List every route and auth path in `API_CONTRACT.md` section 8
- [x] T021 [P] Close the deviation in `specs/006-public-profile-privacy-api/plan.md`
- [x] T022 Run `yarn vitest run`, `yarn tsc --noEmit`, `yarn lint`, `yarn build` and the sign-in check in `specs/009-rate-limit-rollout/quickstart.md`
- [x] T023 Check the new messages visually in light layout on phone and desktop widths (auth forms, `AuthButton`, concert list refusal block in `src/components/ConcertList/concertListInfinite.scss`); compare with the design system and note conflicts
- [x] T024 Count band search requests while typing three band names into `src/components/BandAutocomplete/BandAutocomplete.tsx`, and record the result against SC-003 in `specs/009-rate-limit-rollout/research.md`
- [x] T025 Confirm the privacy policy page under `app/` covers counting sign-in attempts by hashed address before `ENABLE_SHARED_RATE_LIMIT` is enabled in production
- [x] T026 Note on GitHub issue #454 (needs owner approval) that password reset was added, e-mail actions are 3/min, and `secondaryStorage` is not used (`specs/009-rate-limit-rollout/research.md`)

## Dependencies

- T001 before T006, T014, T016.
- US1, US2 and US3 are otherwise independent. T009 and T011 both edit `app/api/concerts/route.ts`; T010 and T013 share one test file.
- Only T026 is open.

## Implementation strategy

MVP is User Story 1. All three stories are implemented; what remains is T026, which needs the owner's approval.

## Phase 7: Convergence

- [x] T028 CRITICAL: Test that a refused "load more recent" request in `src/components/ConcertList/ConcertListInfinite.tsx` shows the wait with a Retry action, keeps the loaded concerts and is not retried automatically, in `src/components/ConcertList/__tests__/rateLimit.test.tsx` per Constitution VII, US3/AC4 (partial)
- [x] T029 Stop normal band-name typing from being refused on `GET /api/bands/search`: get the owner's decision first (own higher limit, which needs FR-002 changed; longer debounce; or a relaxed SC-003), then apply it and re-measure as in `specs/009-rate-limit-rollout/research.md` per SC-003 (partial)
