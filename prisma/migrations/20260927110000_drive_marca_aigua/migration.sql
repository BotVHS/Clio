-- Drive: marca d'aigua dinàmica + còpies traçables (DriveEntrega).
-- Idempotent (IF NOT EXISTS / duplicate_object): la taula DriveNode es va crear
-- fora de les migracions, així que no es pot donar per fet l'estat exacte.

ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "marcaAigua" BOOLEAN NOT NULL DEFAULT false;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "DriveEntregaVia" AS ENUM ('DOWNLOAD', 'PREVIEW', 'ZIP', 'SHARE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveEntrega" (
    "id" TEXT NOT NULL,
    "traceId" VARCHAR(16) NOT NULL,
    "nodeId" TEXT NOT NULL,
    "versionId" TEXT,
    "userId" TEXT,
    "shareId" TEXT,
    "ipHash" VARCHAR(64),
    "userAgent" TEXT,
    "via" "DriveEntregaVia" NOT NULL,
    "nomFitxer" TEXT,
    "destinatari" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveEntrega_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DriveEntrega_traceId_key" ON "DriveEntrega"("traceId");
CREATE INDEX IF NOT EXISTS "DriveEntrega_nodeId_createdAt_idx" ON "DriveEntrega"("nodeId", "createdAt");
CREATE INDEX IF NOT EXISTS "DriveEntrega_userId_createdAt_idx" ON "DriveEntrega"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "DriveEntrega_shareId_idx" ON "DriveEntrega"("shareId");
CREATE INDEX IF NOT EXISTS "DriveEntrega_createdAt_idx" ON "DriveEntrega"("createdAt");
