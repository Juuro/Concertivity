# Quickstart: validate GEO Guide Pages

Check that no dev server is running, then `yarn dev`.

1. Signed out, open `/`, follow each link in "Guides", then "Start free".
2. Open `/guides/nope`: not found.
3. View source of a guide, `/pricing` and a legal page: canonical and `og:image` present; pricing has `FAQPage`.
4. Open `/sitemap.xml`, `/llms.txt`, `/robots.txt`; compare with [the contract](./contracts/public-pages.md).
5. `node screenshot.mjs http://localhost:3000/guides/track-concerts`, at phone and desktop widths.
6. Keyboard: tab through a guide; focus is visible on every link and button.
7. `yarn lint && yarn test:coverage && yarn build`.
