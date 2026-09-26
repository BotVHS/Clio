-- Seguretat: alertes d'accés anòmal (lib/anomaly-detector.ts) i retenció legal /
-- política de retenció per carpeta del Drive (lib/drive-retencio.ts).
-- Idempotent (IF NOT EXISTS / duplicate_object).

-- AlterEnum (notificacions de seguretat per als admins)
ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'SEGURETAT';

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "AlertaSeguretatEstat" AS ENUM ('OBERTA', 'REVISADA', 'DESCARTADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "AlertaSeguretat" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "regla" TEXT NOT NULL,
    "severitat" "LogSeverity" NOT NULL DEFAULT 'WARN',
    "detalls" JSONB NOT NULL,
    "estat" "AlertaSeguretatEstat" NOT NULL DEFAULT 'OBERTA',
    "dedupeKey" TEXT NOT NULL,
    "resoltPerId" TEXT,
    "resoltAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertaSeguretat_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AlertaSeguretat_dedupeKey_key" ON "AlertaSeguretat"("dedupeKey");
CREATE INDEX IF NOT EXISTS "AlertaSeguretat_estat_createdAt_idx" ON "AlertaSeguretat"("estat", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "AlertaSeguretat_userId_idx" ON "AlertaSeguretat"("userId");

-- CreateTable
CREATE TABLE IF NOT EXISTS "DrivePoliticaRetencio" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "legalHold" BOOLEAN NOT NULL DEFAULT false,
    "holdMotiu" TEXT,
    "holdPerId" TEXT,
    "holdAt" TIMESTAMP(3),
    "eliminarDespresDies" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DrivePoliticaRetencio_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DrivePoliticaRetencio_nodeId_key" ON "DrivePoliticaRetencio"("nodeId");
CREATE INDEX IF NOT EXISTS "DrivePoliticaRetencio_legalHold_idx" ON "DrivePoliticaRetencio"("legalHold");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DrivePoliticaRetencio" ADD CONSTRAINT "DrivePoliticaRetencio_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
