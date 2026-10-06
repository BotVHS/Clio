-- Mòdul Parlament: anàlisi IA de les sessions (plens i comissions) a partir de la
-- transcripció pròpia, en quarantena (propostes), compromisos del Govern i cua de
-- feines d'anàlisi (automàtica, en bloc, transversal i seguiment). Idempotent.

ALTER TABLE "EspaiParlamentari" ADD COLUMN IF NOT EXISTS "analisiConfig" JSONB;

CREATE TABLE IF NOT EXISTS "ParlamentAnalisiProposta" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "fase" TEXT NOT NULL,
    "sessioId" TEXT,
    "contingut" JSONB NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "model" TEXT,
    "notes" TEXT,
    "avisos" JSONB,
    "origen" TEXT NOT NULL DEFAULT 'AUTO',
    "font" TEXT,
    "autorId" TEXT,
    "revisatPerId" TEXT,
    "revisatAt" TIMESTAMP(3),
    "motiuRebuig" TEXT,
    "calculat" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentAnalisiProposta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ParlamentAnalisiProposta_espaiId_estat_createdAt_idx" ON "ParlamentAnalisiProposta"("espaiId", "estat", "createdAt");
CREATE INDEX IF NOT EXISTS "ParlamentAnalisiProposta_espaiId_fase_estat_revisatAt_idx" ON "ParlamentAnalisiProposta"("espaiId", "fase", "estat", "revisatAt");
CREATE INDEX IF NOT EXISTS "ParlamentAnalisiProposta_sessioId_idx" ON "ParlamentAnalisiProposta"("sessioId");
DO $$ BEGIN
  ALTER TABLE "ParlamentAnalisiProposta" ADD CONSTRAINT "ParlamentAnalisiProposta_espaiId_fkey"
    FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParlamentAnalisiProposta" ADD CONSTRAINT "ParlamentAnalisiProposta_sessioId_fkey"
    FOREIGN KEY ("sessioId") REFERENCES "ParlamentSessio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ParlamentCompromis" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "sessioId" TEXT NOT NULL,
    "propostaId" TEXT,
    "text" TEXT NOT NULL,
    "autorNom" TEXT,
    "diputatCodi" TEXT,
    "carrec" TEXT,
    "departament" TEXT,
    "grupCodi" TEXT,
    "tema" TEXT,
    "tipus" TEXT NOT NULL DEFAULT 'ALTRE',
    "termini" TEXT,
    "dataPrevista" TIMESTAMP(3),
    "inici" DOUBLE PRECISION,
    "fontId" TEXT,
    "cita" TEXT,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT_VERIFICACIO',
    "seguiment" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentCompromis_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentCompromis_espaiId_numero_key" ON "ParlamentCompromis"("espaiId", "numero");
CREATE INDEX IF NOT EXISTS "ParlamentCompromis_espaiId_estat_idx" ON "ParlamentCompromis"("espaiId", "estat");
CREATE INDEX IF NOT EXISTS "ParlamentCompromis_sessioId_idx" ON "ParlamentCompromis"("sessioId");
DO $$ BEGIN
  ALTER TABLE "ParlamentCompromis" ADD CONSTRAINT "ParlamentCompromis_espaiId_fkey"
    FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParlamentCompromis" ADD CONSTRAINT "ParlamentCompromis_sessioId_fkey"
    FOREIGN KEY ("sessioId") REFERENCES "ParlamentSessio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ParlamentAnalisiFeina" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "fase" TEXT NOT NULL,
    "sessioId" TEXT,
    "ambit" TEXT,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "origen" TEXT NOT NULL DEFAULT 'AUTO',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "pas" TEXT,
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "signatura" TEXT,
    "propostaId" TEXT,
    "model" TEXT,
    "disparadaPer" TEXT,
    "bloquejatFins" TIMESTAMP(3),
    "iniciatAt" TIMESTAMP(3),
    "acabatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentAnalisiFeina_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ParlamentAnalisiFeina_espaiId_estat_idx" ON "ParlamentAnalisiFeina"("espaiId", "estat");
CREATE INDEX IF NOT EXISTS "ParlamentAnalisiFeina_estat_createdAt_idx" ON "ParlamentAnalisiFeina"("estat", "createdAt");
CREATE INDEX IF NOT EXISTS "ParlamentAnalisiFeina_sessioId_idx" ON "ParlamentAnalisiFeina"("sessioId");
DO $$ BEGIN
  ALTER TABLE "ParlamentAnalisiFeina" ADD CONSTRAINT "ParlamentAnalisiFeina_espaiId_fkey"
    FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParlamentAnalisiFeina" ADD CONSTRAINT "ParlamentAnalisiFeina_sessioId_fkey"
    FOREIGN KEY ("sessioId") REFERENCES "ParlamentSessio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
