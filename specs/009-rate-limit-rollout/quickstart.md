# Quickstart

```bash
yarn vitest run app/api src/components
yarn tsc --noEmit && yarn lint
```

Manual, with `yarn dev` (shared store off):

```bash
for i in $(seq 1 11); do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/auth/sign-in/email \
    -H 'content-type: application/json' -H 'origin: http://localhost:3000' \
    -d '{"email":"nobody@example.com","password":"wrong-password"}'
done
```

Expected: ten answers from the sign-in system, then `429`.
