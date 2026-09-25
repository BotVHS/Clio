-- Drive: vincles entre nodes del Drive i registres de Clio (DriveEnllac).
-- Idempotent (IF NOT EXISTS / DO blocks): la taula DriveNode es va crear fora de
-- les migracions (migrate.sql / db push), així que no es pot donar per fet l'estat exacte.

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "DriveEnllacTipus" AS ENUM ('INTERVENCIO', 'PROPOSTA_RESOLUCIO', 'MUNICIPI_DECRET', 'CONEIXEMENT', 'POST_SOCIAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveEnllac" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "entitatTipus" "DriveEnllacTipus" NOT NULL,
    "entitatId" TEXT NOT NULL,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveEnllac_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DriveEnllac_nodeId_entitatTipus_entitatId_key" ON "DriveEnllac"("nodeId", "entitatTipus", "entitatId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveEnllac_entitatTipus_entitatId_idx" ON "DriveEnllac"("entitatTipus", "entitatId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveEnllac" ADD CONSTRAINT "DriveEnllac_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveEnllac" ADD CONSTRAINT "DriveEnllac_creatPerId_fkey" FOREIGN KEY ("creatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
