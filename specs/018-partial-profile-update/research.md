# Research: Partial Profile Updates Keep Omitted Fields

No open unknowns. These are the decisions behind the plan.

## 1. Build the written data from the validated input

- **Decision**: Take `username` and `currency` out of the validated input and pass the remaining fields on as they are.
- **Rationale**: The remaining fields are the four on/off settings. They are optional and never `null`, so the validated input contains exactly the ones that were sent. Unknown fields are dropped by the schema and cannot reach the database.
- **Consequence**: A field added to `updateProfileSchema` later is saved without a change in the route. Only fields that users may set themselves belong in that schema.
- **Alternatives considered**: One condition per field. It does the same with four more lines.

## 2. `username` and `currency` keep their own rules

- **Decision**: Write `username` when it is not `undefined`, with empty text stored as `null`. Write `currency` only when it has a value.
- **Rationale**: A username is optional and must be removable. Empty text must become `null`, because the column is unique and a second user without a name would otherwise collide. A user always has a currency, so an empty one means "unchanged", as today.

## 3. `{}` uses the normal path

- **Decision**: Run the update without profile fields. It returns the current profile.
- **Rationale**: No extra branch, and errors are handled as for every other request. Only the technical `updatedAt` timestamp moves, which is not a profile field.
- **Alternatives considered**: A separate read for `{}`. More code for no visible difference.

## 4. No read before the write

- **Decision**: Do not fill omitted fields with values read from the database.
- **Rationale**: Two simultaneous requests could otherwise undo each other's change.

## 5. Strict comparison in the tests

- **Decision**: Compare the written data with `toStrictEqual`.
- **Rationale**: `toHaveBeenCalledWith` treats a key set to `undefined` like a missing key. The issue requires that omitted fields have no key at all.
