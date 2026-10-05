-- Mòdul Parlament: composició (grups parlamentaris i diputats) per espai i
-- legislatura, importada des de JSON/CSV. Idempotent (es pot tornar a executar).

DO $$ BEGIN
  CREATE TYPE "ParlamentGrupTipus" AS ENUM ('GRUP', 'MIXT', 'SUBGRUP');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ParlamentGrup" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "codi" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "sigles" TEXT,
    "color" TEXT,
    "tipus" "ParlamentGrupTipus" NOT NULL DEFAULT 'GRUP',
    "grupPareId" TEXT,
    "propi" BOOLEAN NOT NULL DEFAULT false,
    "govern" BOOLEAN NOT NULL DEFAULT false,
    "url" TEXT,
    "dataConstitucio" TIMESTAMP(3),
    "carrecs" JSONB,
    "nDiputats" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentGrup_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentDiputat" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "codi" TEXT NOT NULL,
    "nom" TEXT,
    "cognoms" TEXT,
    "nomComplet" TEXT NOT NULL,
    "grupId" TEXT,
    "circumscripcio" TEXT,
    "partit" TEXT,
    "carrecGrup" TEXT,
    "carrecs" JSONB,
    "dataAlta" TIMESTAMP(3),
    "dataBaixa" TIMESTAMP(3),
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "propi" BOOLEAN NOT NULL DEFAULT false,
    "email" TEXT,
    "web" TEXT,
    "xarxes" JSONB,
    "foto" TEXT,
    "biografia" TEXT,
    "url" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentDiputat_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentGrup_espaiId_legislatura_codi_key" ON "ParlamentGrup"("espaiId", "legislatura", "codi");
CREATE INDEX IF NOT EXISTS "ParlamentGrup_espaiId_legislatura_idx" ON "ParlamentGrup"("espaiId", "legislatura");
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentDiputat_espaiId_legislatura_codi_key" ON "ParlamentDiputat"("espaiId", "legislatura", "codi");
CREATE INDEX IF NOT EXISTS "ParlamentDiputat_espaiId_legislatura_idx" ON "ParlamentDiputat"("espaiId", "legislatura");
CREATE INDEX IF NOT EXISTS "ParlamentDiputat_grupId_idx" ON "ParlamentDiputat"("grupId");

DO $$ BEGIN
  ALTER TABLE "ParlamentGrup" ADD CONSTRAINT "ParlamentGrup_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentGrup" ADD CONSTRAINT "ParlamentGrup_grupPareId_fkey" FOREIGN KEY ("grupPareId") REFERENCES "ParlamentGrup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentDiputat" ADD CONSTRAINT "ParlamentDiputat_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentDiputat" ADD CONSTRAINT "ParlamentDiputat_grupId_fkey" FOREIGN KEY ("grupId") REFERENCES "ParlamentGrup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
