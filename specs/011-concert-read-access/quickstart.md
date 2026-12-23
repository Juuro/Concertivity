# Quickstart

```bash
yarn test
yarn lint
yarn build
```

With a dev server running:

```bash
curl -i http://localhost:3000/api/concerts/<id>   # 401
```

Signed in (dev login), an attended concert answers 200 and any other id answers 404. See [contract](./contracts/get-concert.md).
