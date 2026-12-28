# Concertivity

Track every concert you've been to. Next.js App Router frontend with Prisma/PostgreSQL and Better Auth techstack.

Repository: [github.com/Juuro/Concertivity](https://github.com/Juuro/Concertivity)

Live app: [concertivity.app](https://concertivity.app/)

## What is free, what is paid

Free, with no credit card needed: signing up, unlimited concert logging, the map, statistics, band pages and public profiles.

Paid: Superfan is an optional paid tier that is not on sale yet. None of the features above require it.

Files in `docs/archive/` are old planning notes and do not describe the product.

## Getting Started

### Prerequisites

- **Node.js 22** (see `.nvmrc`)
- **Yarn 4** (see `packageManager` in `package.json`; enable via [Corepack](https://nodejs.org/api/corepack.html) if needed)
- **PostgreSQL** — connection string for Prisma (`DATABASE_URL`)
- **Photon** reverse geocoding (no API key; please be fair with usage)

### Installation

1. Clone the repository.
2. Install dependencies:

```bash
yarn install
```

3. Copy the environment template and fill in values (see [Environment variables](#environment-variables)):

```bash
cp .env.example .env.local
```

4. Create the database schema (requires `DATABASE_URL`):

```bash
yarn db:migrate
```

5. Start the development server:

```bash
yarn dev
```

Open [http://localhost:3000](http://localhost:3000) to view the app.

### Scripts

| Command                                                  | Description                                                                                              |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `yarn dev`                                               | Generate Prisma client and start the Next.js dev server                                                  |
| `yarn build`                                             | Generate Prisma client and production build                                                              |
| `yarn start`                                             | Start the production server                                                                              |
| `yarn lint`                                              | Run ESLint                                                                                               |
| `yarn format`                                            | Format with Prettier                                                                                     |
| `yarn test`                                              | Run Vitest once                                                                                          |
| `yarn test:watch`                                        | Vitest watch mode                                                                                        |
| `yarn test:coverage`                                     | Vitest with coverage                                                                                     |
| `yarn db:generate`                                       | `prisma generate`                                                                                        |
| `yarn db:migrate`                                        | `prisma migrate dev`                                                                                     |
| `yarn db:migrate:deploy`                                 | `prisma migrate deploy` (e.g. production)                                                                |
| `yarn db:push`                                           | `prisma db push` (prototype / non-migration workflows)                                                   |
| `yarn db:reset`                                          | `prisma migrate reset`                                                                                   |
| `yarn db:studio`                                         | Open Prisma Studio                                                                                       |
| `yarn commitlint --edit <file>`                          | Validate a commit message file (the Husky `commit-msg` hook passes `.git/COMMIT_EDITMSG`)                |
| `yarn tsx --env-file=.env scripts/prefetch-geocoding.ts` | Optional: prefetch Photon geocoding cache from concert coordinates in Postgres                           |

## Environment variables

Authoritative template: [.env.example](.env.example). Highlights:

- **Database** — `DATABASE_URL` (use the pooled Prisma URL on Vercel when offered).
- **Auth** — `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, and OAuth client IDs/secrets (e.g. GitHub; Google optional).
- **Integrations (optional)** — Ticketmaster, Resend (email), PostHog, Sentry, GitHub feedback escalation tokens, `CRON_SECRET` for secured cron routes.

Feature flags (`ENABLE_MUSICBRAINZ`, `ENABLE_MAP_PAGE`, `ENABLE_STATISTICS_WIDGET`, etc.) are documented in `.env.example`.

## API endpoints

| Method          | Path                                   | Description                                                          |
| --------------- | -------------------------------------- | -------------------------------------------------------------------- |
| `POST`          | `/api/feedback`                        | In-app feedback (validated, rate limited).                           |
| `GET`           | `/api/admin/feedback`                  | Admin queue (`queue=active` default or `all`, filters, pagination).  |
| `GET` / `PATCH` | `/api/admin/feedback/[id]`             | Admin detail and triage updates.                                     |
| `POST`          | `/api/admin/feedback/[id]/github`      | Create a linked GitHub issue.                                        |
| `POST`          | `/api/admin/feedback/[id]/github/sync` | Refresh linked issue state from GitHub.                              |
| `GET`           | `/api/cron/feedback-github-sync`       | Cron: batch-sync stale issues (`Authorization: Bearer CRON_SECRET`). |

Other routes under `app/api/` cover authentication, concerts, bands, venues, festivals, user profile, and admin tools.

## Releases

Version bumps, `CHANGELOG.md`, git tags, and GitHub Releases are automated with [Release Please](https://github.com/googleapis/release-please) (`.github/workflows/release-please.yml`) when changes on `main` follow [Conventional Commits](https://www.conventionalcommits.org/). Open and merge the release PR when you want to ship a new version.

Pull request titles are checked by `.github/workflows/conventional-commits.yml` (use titles like `feat: …` or `fix: …`, especially if you squash-merge).

## History

The project was migrated from Gatsby to Next.js (App Router). Older migration notes are not shipped in this repo; use git history if you need the full story.

## Tech stack

- **Next.js 16** — App Router
- **React 19**
- **Prisma** — PostgreSQL
- **Better Auth** — sessions and OAuth
- **MapLibre GL** — maps
- **SCSS modules** — styling
- **MusicBrainz**, **Wikidata** and **Wikimedia Commons** — band names, websites, genres and images (optional, feature-flagged, no API key)
- **Photon** — reverse geocoding
- **Sentry** / **PostHog** — error monitoring and analytics (optional, env-gated)
