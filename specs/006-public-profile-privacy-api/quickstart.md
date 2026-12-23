# Quickstart: Validate Public Profile Privacy in `GET /api/concerts`

## Prerequisites

- `yarn install`, a local database with seed data, and a dev server (check one is not already running before `yarn dev`).
- Two users: **alice** (public, `hideLocationPublic` and `hideCostPublic` on, concerts with cost and notes, at least one future concert) and **bob** (non-public).

## Automated

```bash
yarn test app/api/concerts src/lib/concerts/__tests__/public-privacy.test.ts
yarn test
yarn lint && yarn tsc --noEmit
```

Expected: both new test files pass, with cases for username path, userId path, hidden location, hidden cost, notes, non-public user, missing user, owner by identity, and conflicting params.

## Manual (unauthenticated)

```bash
curl -s "localhost:3000/api/concerts?username=alice" | jq '.items[0] | {venue, cost, attendance}'
curl -s "localhost:3000/api/concerts?userId=<alice-id>" | jq '.items[0] | {venue, cost, attendance}'
```

Expected: both give `venue: null`, `cost: null`, `attendance.cost: null`, `attendance.notes: null`, and no future dates.

```bash
curl -si "localhost:3000/api/concerts?username=bob" | head -1
curl -si "localhost:3000/api/concerts?userId=<bob-id>" | head -1
curl -si "localhost:3000/api/concerts?userId=does-not-exist" | head -1
```

Expected: all three return `404` with the same body.

## Manual (signed in as bob)

Request `?userId=<bob-id>` and `?username=bob` with bob's session cookie. Expected: 200 with full cost, notes and location.

## Regression

Open `/u/alice` in the browser. The list loads, scrolls and shows no hidden data.
