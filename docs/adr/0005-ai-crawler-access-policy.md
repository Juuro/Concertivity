# 0005. AI crawler access policy

Status: Accepted
Date: 2026-12-23

## Context

Concertivity wants AI products to recommend it and describe it correctly. The same site hosts user profiles that are shareable by link but are not meant to be discovered or summarised. A `noindex` tag keeps a page out of search results, but does not stop training bots or answer bots from reading it.

## Decision

Training bots and answer bots may read public product, legal and guide pages. Both are disallowed from user profiles and private areas in `robots.txt`. Search engines may fetch profiles so that they can read their `noindex` tag.

## Consequences

- Easier: models and AI search products can learn about and cite the product.
- Harder: `robots.txt` needs a separate rule group for AI bots that repeats the shared rules, and its list of user agents has to be kept up to date.
- Accepted: pages already collected for training cannot be withdrawn. `robots.txt` is a request, so a bot that ignores it can still read public profiles.
- Alternative rejected: blocking training bots and allowing only answer bots. Public pages hold no user data and exist to be known.
