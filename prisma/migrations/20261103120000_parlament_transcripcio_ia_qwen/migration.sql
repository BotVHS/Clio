-- Mòdul Parlament: transcripció pròpia (WhisperX) com a font principal de tots els
-- plens i comissions, campanyes en bloc i revisió amb Qwen («Corregir i identificar
-- parlants»), amb versions. Idempotent.

ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioEstat" TEXT;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioProgres" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioFase" TEXT;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioError" TEXT;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioAuto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioDisparadaPer" TEXT;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioBloquejatFins" TIMESTAMP(3);
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioProposta" JSONB;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisio" JSONB;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioVersio" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ParlamentTranscripcioIa" ADD COLUMN IF NOT EXISTS "revisioAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "ParlamentTranscripcioIa_espaiId_revisioEstat_idx" ON "ParlamentTranscripcioIa"("espaiId", "revisioEstat");

CREATE TABLE IF NOT EXISTS "ParlamentTranscripcioIaVersio" (
    "id" TEXT NOT NULL,
    "transcripcioIaId" TEXT NOT NULL,
    "versio" INTEGER NOT NULL,
    "origen" TEXT NOT NULL,
    "transcripcio" JSONB NOT NULL,
    "parlants" JSONB,
    "segmentsParlant" JSONB,
    "model" TEXT,
    "resum" JSONB,
    "creatPer" TEXT,
    "motiu" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentTranscripcioIaVersio_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentTranscripcioIaVersio_transcripcioIaId_versio_key" ON "ParlamentTranscripcioIaVersio"("transcripcioIaId", "versio");
DO $$ BEGIN
  ALTER TABLE "ParlamentTranscripcioIaVersio" ADD CONSTRAINT "ParlamentTranscripcioIaVersio_transcripcioIaId_fkey"
    FOREIGN KEY ("transcripcioIaId") REFERENCES "ParlamentTranscripcioIa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ParlamentTranscripcioIaCampanya" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "ambit" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'ACTIVA',
    "maxHoresDia" INTEGER,
    "revisaQwen" BOOLEAN NOT NULL DEFAULT false,
    "creadaPer" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentTranscripcioIaCampanya_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentTranscripcioIaCampanya_espaiId_ambit_key" ON "ParlamentTranscripcioIaCampanya"("espaiId", "ambit");
DO $$ BEGIN
  ALTER TABLE "ParlamentTranscripcioIaCampanya" ADD CONSTRAINT "ParlamentTranscripcioIaCampanya_espaiId_fkey"
    FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Cercador: els fragments de la transcripció oficial (torns DSPC/transcripció i
-- documents DSPC) i els de la transcripció pròpia es tornen a pujar a Meilisearch
-- amb l'atribut filtrable «fontText» (la oficial queda fora de la cerca per defecte).
UPDATE "ParlamentChunk" SET "hashIndexat" = NULL
WHERE "tipus" IN ('TORN', 'DOCUMENT') OR "origen" LIKE 'videoia:%';
