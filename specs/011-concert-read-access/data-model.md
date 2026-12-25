# Data Model

No schema change.

- **Concert**: shared event. `userId` and `cost` are deprecated and not consulted.
- **UserConcert**: one user's attendance. Its existence grants read access; its cost, notes and support acts are the only per-user data returned.
