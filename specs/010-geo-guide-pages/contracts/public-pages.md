# Contract: public pages

## `GET /guides/{slug}`
- Known slug: 200 without a session. One `h1`; answer, steps, product section, link to `/register`, links to the other three guides.
- Unknown slug: the not-found page with `noindex`. The status is 200, because the response is already streaming (root layout `Suspense`); other not-found pages in the app behave the same.
- Metadata: unique title and description; canonical `{siteUrl}/guides/{slug}`; Open Graph spread from `baseOpenGraph` with title, description and URL.
- No account data, no new client code.

## Sitemap and `llms.txt`
- Both list all four guide URLs.

## `robots.txt`
- Unchanged. Neither rule group blocks `/guides/`.

## Pricing and legal pages
- `/pricing`, `/imprint`, `/privacy`, `/terms`, `/revocation` each emit one canonical URL, their own.
- `/pricing` emits `FAQPage` JSON-LD whose questions and answers equal `PRICING_FAQ`, with `<` escaped.

## Preview image
- Pages without their own image: `/og-default.png`.
- Profile with avatar: the avatar. Profile without: the default.
