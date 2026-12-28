-- Banning a user now deletes their sessions. Do the same once for users who were
-- banned before, and for sessions in which a banned admin impersonates somebody.
-- "banExpires" holds UTC without a time zone.
DELETE FROM "session" AS s
USING "user" AS u
WHERE (s."userId" = u."id" OR s."impersonatedBy" = u."id")
  AND u."banned" = true
  AND (u."banExpires" IS NULL OR u."banExpires" > (now() AT TIME ZONE 'UTC'));
