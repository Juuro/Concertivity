# Implementation Plan: Error-Only Session Replay

**Branch**: `005-error-only-session-replay` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-error-only-session-replay/spec.md`

## Summary

Stop random 10% session recording by Sentry. Keep replay only when an error occurs (buffer mode), and update the privacy policy to say so. No banner, no consent gate (issue #227, Option B). Research found Sentry's replay writes a `sessionStorage` key by default; plan D1 proposes switching that off.

## Technical Context

**Language/Version**: TypeScript (strict), Next.js App Router

**Primary Dependencies**: `@sentry/nextjs` ^10.75.2 (bundles `@sentry/replay`)

**Storage**: N/A (no database change; optional browser `sessionStorage` removal, see D1)

**Testing**: Vitest (`yarn test`), ESLint (`yarn lint`)

**Target Platform**: Browser client; privacy page is a server-rendered route

**Project Type**: web application (single Next.js project)

**Performance Goals**: N/A (fewer recordings only reduces load)

**Constraints**: No new cookie or non-essential identifier (FR-003); CSP unchanged (same Sentry endpoints); Yarn 4 only; SCSS/no inline styles (not touched)

**Scale/Scope**: 1 config file, 1 page of copy, 1 test

## Constitution Check

*GATE: passes before and after Phase 1.*

- Principle I (privacy): no new tracking cookie or identifier. Sentry already a listed sub-processor; privacy policy updated in the same change. Gate passes.
- Impact statement (constitution requires it): security/privacy — see above; data model — none; concurrency/caching — none; external APIs — Sentry only, no new calls or endpoints (CSP unchanged). Feature flags: none involved.
- Other principles: not touched. Gate passes.
- No ADR: one config value plus copy, no decision outliving the feature.

## Decisions

- **D1 (needs owner confirmation)**: set `stickySession: false` on the Sentry replay integration so no `sessionStorage` entry is written (research R3). Trade-off: replay covers only the current page load after a full reload. Fallback if rejected: keep default and disclose the `sessionStorage` entry in the policy.
- **D2**: keep masking defaults (R2).
- **D3**: replay independent of the Settings identifier toggle (R4, FR-007).

## Project Structure

### Documentation (this feature)

```text
specs/005-error-only-session-replay/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
└── tasks.md             # created by /speckit-tasks
```

No `contracts/`: no interface changes.

### Source Code (repository root)

```text
instrumentation-client.ts          # sample rates, stickySession, comment fix
app/privacy/page.tsx               # monitoring bullet (~L122), processor list (~L200)
src/lib/sentry-replay-config.ts    # new: small exported config constant (testable)
src/lib/__tests__/sentry-replay-config.test.ts   # new: asserts rates and stickySession
```

**Structure Decision**: Extract replay options into a tiny module so Vitest can assert them without importing `instrumentation-client.ts` (which runs `Sentry.init` and PostHog setup on import).

## Planned Changes

1. New `sentry-replay-config.ts` exporting `replaysSessionSampleRate: 0`, `replaysOnErrorSampleRate: 1.0`, and the integration options (`stickySession: false` per D1).
2. `instrumentation-client.ts`: use that config; remove the stale "10%" comment.
3. Privacy page, monitoring bullet: add error-only replay sentence with purpose and Art. 6(1)(f); state the Settings toggle only controls the identifier.
4. Privacy page, processor list: Sentry also processes error-triggered replay data.
5. Check PostHog replay text (~L454, ~L503) for consistency; edit only if contradictory.
6. Unit test for config values.

## Complexity Tracking

No violations.
