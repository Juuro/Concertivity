-- The unique index allows at most one empty slug. Give only that band a
-- permanent URL; keep its id, concert associations and all working URLs.
UPDATE "band"
SET "slug" = 'band-' || gen_random_uuid()::text
WHERE "slug" = '';
