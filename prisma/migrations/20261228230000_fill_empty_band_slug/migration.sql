-- Names without Latin letters used to get an empty slug, so the band had no
-- page. The unique index allows at most one such row. The band is still found
-- by its name, so the new slug does not have to match the generated one.
UPDATE "band"
SET "slug" = 'band-' || gen_random_uuid()::text
WHERE "slug" = '';
