-- Normalitza "DriveShare" en bases de dades antigues creades amb migrate.sql
-- (que la creava sense grupId/permis/createdAt i amb l'enum de tipus sense GRUP).
-- Files antigues amb createdAt/permis a NULL feien petar Prisma ("Inconsistent
-- column data") i /api/drive/shares retornava Internal Server Error.
-- Idempotent: es pot executar diverses vegades.

ALTER TYPE "DriveShareTipus" ADD VALUE IF NOT EXISTS 'GRUP';

ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "grupId" TEXT;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3);
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);

UPDATE "DriveShare" SET "createdAt" = CURRENT_TIMESTAMP WHERE "createdAt" IS NULL;
ALTER TABLE "DriveShare" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DriveShare" ALTER COLUMN "createdAt" SET NOT NULL;

UPDATE "DriveShare" SET "permis" = 'ESCRIPTURA' WHERE "permis" IS NULL;
ALTER TABLE "DriveShare" ALTER COLUMN "permis" SET DEFAULT 'ESCRIPTURA';
ALTER TABLE "DriveShare" ALTER COLUMN "permis" SET NOT NULL;

UPDATE "DriveShare" SET "usos" = 0 WHERE "usos" IS NULL;
UPDATE "DriveShare" SET "bytesRebuts" = 0 WHERE "bytesRebuts" IS NULL;

-- Comparticions orfes (node o grup inexistents) no poden existir amb les FK;
-- les antigues sense FK de grup es netegen abans de crear-la.
DELETE FROM "DriveShare" s WHERE s."grupId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Grup" g WHERE g."id" = s."grupId");
UPDATE "DriveShare" s SET "userId" = NULL WHERE s."userId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u."id" = s."userId");

CREATE INDEX IF NOT EXISTS "DriveShare_grupId_idx" ON "DriveShare"("grupId");
CREATE UNIQUE INDEX IF NOT EXISTS "DriveShare_nodeId_grupId_key" ON "DriveShare"("nodeId", "grupId");

DO $$ BEGIN
  ALTER TABLE "DriveShare" ADD CONSTRAINT "DriveShare_grupId_fkey"
    FOREIGN KEY ("grupId") REFERENCES "Grup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DriveShare" ADD CONSTRAINT "DriveShare_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
