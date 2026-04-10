-- migrate.sql — migracions manuals de base de dades per a Clio
-- Executa aquest fitxer contra la base de dades PostgreSQL per aplicar canvis estructurals
-- que complementen les migracions de Prisma.

-- ─── Migracions v2 ────────────────────────────────────────────────────────────

ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "color" TEXT;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
