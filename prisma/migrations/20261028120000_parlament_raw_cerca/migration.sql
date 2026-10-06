-- Mòdul Parlament: arxiu en brut de tot el que es descarrega de parlament.cat,
-- documents (BOPC/DSPC/transcripcions) amb el text extret, índex de cerca
-- (fragments + embeddings) i cerques desades. Registre font complet (raw) als
-- grups, diputats, iniciatives i tràmits. Idempotent (es pot tornar a executar).

ALTER TABLE "ParlamentGrup" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentDiputat" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentIniciativa" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentTramit" ADD COLUMN IF NOT EXISTS "raw" JSONB;

CREATE TABLE IF NOT EXISTS "ParlamentFontRaw" (
    "id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "urlClau" TEXT NOT NULL,
    "metode" TEXT NOT NULL DEFAULT 'GET',
    "peticio" TEXT,
    "font" TEXT NOT NULL,
    "clau" TEXT,
    "status" INTEGER NOT NULL,
    "contentType" TEXT,
    "sha256" TEXT NOT NULL,
    "mida" INTEGER NOT NULL,
    "cos" BYTEA,
    "fitxer" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vistAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "vegades" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "ParlamentFontRaw_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentFontRaw_urlClau_sha256_key" ON "ParlamentFontRaw"("urlClau", "sha256");
CREATE INDEX IF NOT EXISTS "ParlamentFontRaw_font_fetchedAt_idx" ON "ParlamentFontRaw"("font", "fetchedAt");
CREATE INDEX IF NOT EXISTS "ParlamentFontRaw_urlClau_fetchedAt_idx" ON "ParlamentFontRaw"("urlClau", "fetchedAt");
CREATE INDEX IF NOT EXISTS "ParlamentFontRaw_sha256_idx" ON "ParlamentFontRaw"("sha256");
CREATE INDEX IF NOT EXISTS "ParlamentFontRaw_clau_idx" ON "ParlamentFontRaw"("clau");
CREATE INDEX IF NOT EXISTS "ParlamentFontRaw_fetchedAt_idx" ON "ParlamentFontRaw"("fetchedAt");

CREATE TABLE IF NOT EXISTS "ParlamentDocument" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "legislatura" TEXT,
    "tipus" TEXT NOT NULL,
    "serie" TEXT,
    "numero" TEXT,
    "titol" TEXT,
    "data" TIMESTAMP(3),
    "url" TEXT NOT NULL,
    "idDocument" TEXT,
    "rawId" TEXT,
    "sha256" TEXT,
    "mida" INTEGER,
    "pagines" INTEGER,
    "textPagines" JSONB,
    "caracters" INTEGER,
    "refs" JSONB,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "extretAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentDocument_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentDocument_espaiId_url_key" ON "ParlamentDocument"("espaiId", "url");
CREATE INDEX IF NOT EXISTS "ParlamentDocument_espaiId_tipus_data_idx" ON "ParlamentDocument"("espaiId", "tipus", "data");
CREATE INDEX IF NOT EXISTS "ParlamentDocument_espaiId_estat_idx" ON "ParlamentDocument"("espaiId", "estat");

CREATE TABLE IF NOT EXISTS "ParlamentChunk" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "origen" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "tipus" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "legislatura" TEXT,
    "data" TIMESTAMP(3),
    "organ" TEXT,
    "tipologia" TEXT,
    "numTram" TEXT,
    "grupCodi" TEXT,
    "diputatCodi" TEXT,
    "ruta" TEXT,
    "url" TEXT,
    "meta" JSONB,
    "hashText" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "embeddedAt" TIMESTAMP(3),
    "hashIndexat" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentChunk_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentChunk_espaiId_origen_ordre_key" ON "ParlamentChunk"("espaiId", "origen", "ordre");
CREATE INDEX IF NOT EXISTS "ParlamentChunk_espaiId_tipus_idx" ON "ParlamentChunk"("espaiId", "tipus");
CREATE INDEX IF NOT EXISTS "ParlamentChunk_espaiId_area_idx" ON "ParlamentChunk"("espaiId", "area");
CREATE INDEX IF NOT EXISTS "ParlamentChunk_espaiId_hashText_idx" ON "ParlamentChunk"("espaiId", "hashText");
CREATE INDEX IF NOT EXISTS "ParlamentChunk_espaiId_numTram_idx" ON "ParlamentChunk"("espaiId", "numTram");

CREATE TABLE IF NOT EXISTS "ParlamentCercaDesada" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "q" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'hibrid',
    "filtres" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentCercaDesada_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ParlamentCercaDesada_espaiId_userId_idx" ON "ParlamentCercaDesada"("espaiId", "userId");

DO $$ BEGIN
  ALTER TABLE "ParlamentDocument" ADD CONSTRAINT "ParlamentDocument_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParlamentChunk" ADD CONSTRAINT "ParlamentChunk_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParlamentCercaDesada" ADD CONSTRAINT "ParlamentCercaDesada_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
