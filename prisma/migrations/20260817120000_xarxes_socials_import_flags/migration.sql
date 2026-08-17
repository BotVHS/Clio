-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "OrigenPost" AS ENUM ('MANUAL', 'IMPORTAT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "FlagEditorial" AS ENUM ('BO', 'CONTROVERSIAL', 'CRITIC');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- AlterTable: CompteSocial — estat d'importació automàtica
ALTER TABLE "CompteSocial" ADD COLUMN IF NOT EXISTS "syncEstat" "AnalisiEstat" NOT NULL DEFAULT 'PENDENT';
ALTER TABLE "CompteSocial" ADD COLUMN IF NOT EXISTS "sincronitzatAt" TIMESTAMP(3);
ALTER TABLE "CompteSocial" ADD COLUMN IF NOT EXISTS "syncError" TEXT;

-- AlterTable: PostSocial — origen, deduplicació i curació manual
ALTER TABLE "PostSocial" ADD COLUMN IF NOT EXISTS "origen" "OrigenPost" NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "PostSocial" ADD COLUMN IF NOT EXISTS "externalId" TEXT;
ALTER TABLE "PostSocial" ADD COLUMN IF NOT EXISTS "enBaseConeixement" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PostSocial" ADD COLUMN IF NOT EXISTS "flagEditorial" "FlagEditorial";

-- CreateTable: TwitterScraperSessio
CREATE TABLE IF NOT EXISTS "TwitterScraperSessio" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "cookies" JSONB,
    "username" TEXT,
    "lastLogin" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TwitterScraperSessio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CompteSocial_syncEstat_idx" ON "CompteSocial"("syncEstat");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PostSocial_enBaseConeixement_idx" ON "PostSocial"("enBaseConeixement");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "PostSocial_flagEditorial_idx" ON "PostSocial"("flagEditorial");

-- CreateIndex (deduplicació: un mateix post extern no es pot importar dues vegades per compte)
CREATE UNIQUE INDEX IF NOT EXISTS "PostSocial_compteId_externalId_key" ON "PostSocial"("compteId", "externalId");
