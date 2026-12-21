# Data Model: Error-Only Session Replay

No persistent entities, schema changes, or migrations.

- **Error-triggered replay**: transient, held in browser memory and sent to Sentry only after an error. Not stored by Concertivity.
- **Browser storage**: with `stickySession: false` (plan D1), none. With default behavior, one `sessionStorage` key `sentryReplaySession` (random id, cleared when the tab closes).
