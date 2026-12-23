-- Align DB with schema: `@updatedAt` is set by Prisma Client and has no DB-level default.
ALTER TABLE "app_feedback" ALTER COLUMN "updatedAt" DROP DEFAULT;
