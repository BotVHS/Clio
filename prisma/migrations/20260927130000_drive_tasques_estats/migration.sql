-- Drive: estats de document (ESBORRANY/REVISIO/APROVAT/ARXIVAT), tasques i
-- revisions assignades amb venciment, i ajornament de notificacions ("Per a mi").
-- Idempotent: DriveNode es va crear fora de les migracions.

-- Enums
DO $$ BEGIN
  CREATE TYPE "DriveEstat" AS ENUM ('ESBORRANY', 'REVISIO', 'APROVAT', 'ARXIVAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'DRIVE_TASCA';
ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'DRIVE_VENCIMENT';

-- Columnes noves
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "estat" "DriveEstat";
ALTER TABLE "Notificacio" ADD COLUMN IF NOT EXISTS "posposadaFins" TIMESTAMP(3);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveTasca" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "assignatId" TEXT NOT NULL,
    "creatPerId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "venciment" TIMESTAMP(3),
    "fetaAt" TIMESTAMP(3),
    "recordatoriEnviatAt" TIMESTAMP(3),
    "vencudaAvisadaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveTasca_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveTasca_assignatId_fetaAt_idx" ON "DriveTasca"("assignatId", "fetaAt");
CREATE INDEX IF NOT EXISTS "DriveTasca_venciment_idx" ON "DriveTasca"("venciment");
CREATE INDEX IF NOT EXISTS "DriveTasca_nodeId_idx" ON "DriveTasca"("nodeId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveTasca" ADD CONSTRAINT "DriveTasca_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "DriveTasca" ADD CONSTRAINT "DriveTasca_assignatId_fkey" FOREIGN KEY ("assignatId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "DriveTasca" ADD CONSTRAINT "DriveTasca_creatPerId_fkey" FOREIGN KEY ("creatPerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
