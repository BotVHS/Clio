-- Organigrama: esquemes visuals de l'organització del partit.
-- Idempotent (IF NOT EXISTS / duplicate_object), com la resta de migracions recents.

DO $$ BEGIN
  CREATE TYPE "OrganigramaAmbit" AS ENUM ('NACIONAL', 'VEGUERIA', 'COMARCAL', 'LOCAL', 'SECTORIAL', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "Organigrama" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "ambit" "OrganigramaAmbit" NOT NULL DEFAULT 'NACIONAL',
    "territori" TEXT,
    "dades" JSONB NOT NULL,
    "miniatura" TEXT,
    "revisio" INTEGER NOT NULL DEFAULT 1,
    "arxivat" BOOLEAN NOT NULL DEFAULT false,
    "creatPerId" TEXT,
    "editatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Organigrama_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "OrganigramaVersio" (
    "id" TEXT NOT NULL,
    "organigramaId" TEXT NOT NULL,
    "nom" TEXT,
    "revisio" INTEGER NOT NULL,
    "dades" JSONB NOT NULL,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganigramaVersio_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Organigrama_arxivat_updatedAt_idx" ON "Organigrama"("arxivat", "updatedAt");
CREATE INDEX IF NOT EXISTS "Organigrama_ambit_idx" ON "Organigrama"("ambit");
CREATE INDEX IF NOT EXISTS "OrganigramaVersio_organigramaId_createdAt_idx" ON "OrganigramaVersio"("organigramaId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "Organigrama" ADD CONSTRAINT "Organigrama_creatPerId_fkey" FOREIGN KEY ("creatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "Organigrama" ADD CONSTRAINT "Organigrama_editatPerId_fkey" FOREIGN KEY ("editatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "OrganigramaVersio" ADD CONSTRAINT "OrganigramaVersio_organigramaId_fkey" FOREIGN KEY ("organigramaId") REFERENCES "Organigrama"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "OrganigramaVersio" ADD CONSTRAINT "OrganigramaVersio_creatPerId_fkey" FOREIGN KEY ("creatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
