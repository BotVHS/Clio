-- Plens: ordre del dia, índex de cerca (fragments + embeddings), anàlisis IA en quarantena i compromisos.

ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "ordreDia" TEXT;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "indexAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "MunicipiPleFragment" (
    "id" TEXT NOT NULL,
    "pleId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'TRANSCRIPCIO',
    "ordre" INTEGER NOT NULL,
    "segInici" INTEGER NOT NULL,
    "segFi" INTEGER NOT NULL,
    "speaker" TEXT,
    "inici" DOUBLE PRECISION NOT NULL,
    "fi" DOUBLE PRECISION NOT NULL,
    "text" TEXT NOT NULL,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiPleFragment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPleFragment_espaiId_idx" ON "MunicipiPleFragment"("espaiId");
CREATE INDEX IF NOT EXISTS "MunicipiPleFragment_pleId_ordre_idx" ON "MunicipiPleFragment"("pleId", "ordre");

CREATE TABLE IF NOT EXISTS "MunicipiAnalisiProposta" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "fase" TEXT NOT NULL,
    "pleId" TEXT,
    "contingut" JSONB NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "model" TEXT,
    "notes" TEXT,
    "avisos" JSONB,
    "origen" TEXT NOT NULL DEFAULT 'MCP',
    "autorId" TEXT,
    "revisatPerId" TEXT,
    "revisatAt" TIMESTAMP(3),
    "motiuRebuig" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiAnalisiProposta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiAnalisiProposta_espaiId_estat_createdAt_idx" ON "MunicipiAnalisiProposta"("espaiId", "estat", "createdAt");
CREATE INDEX IF NOT EXISTS "MunicipiAnalisiProposta_pleId_idx" ON "MunicipiAnalisiProposta"("pleId");

CREATE TABLE IF NOT EXISTS "MunicipiCompromis" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "pleId" TEXT NOT NULL,
    "propostaId" TEXT,
    "text" TEXT NOT NULL,
    "autorRegidorId" TEXT,
    "grupId" TEXT,
    "tema" TEXT,
    "tipus" TEXT NOT NULL DEFAULT 'ALTRE',
    "dataPrevista" TIMESTAMP(3),
    "inici" DOUBLE PRECISION,
    "cita" TEXT,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT_VERIFICACIO',
    "seguiment" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiCompromis_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiCompromis_espaiId_numero_key" ON "MunicipiCompromis"("espaiId", "numero");
CREATE INDEX IF NOT EXISTS "MunicipiCompromis_espaiId_estat_idx" ON "MunicipiCompromis"("espaiId", "estat");
CREATE INDEX IF NOT EXISTS "MunicipiCompromis_pleId_idx" ON "MunicipiCompromis"("pleId");

DO $$ BEGIN
  ALTER TABLE "MunicipiPleFragment" ADD CONSTRAINT "MunicipiPleFragment_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiPleFragment" ADD CONSTRAINT "MunicipiPleFragment_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiAnalisiProposta" ADD CONSTRAINT "MunicipiAnalisiProposta_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiAnalisiProposta" ADD CONSTRAINT "MunicipiAnalisiProposta_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiAnalisiProposta" ADD CONSTRAINT "MunicipiAnalisiProposta_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiAnalisiProposta" ADD CONSTRAINT "MunicipiAnalisiProposta_revisatPerId_fkey" FOREIGN KEY ("revisatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiCompromis" ADD CONSTRAINT "MunicipiCompromis_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiCompromis" ADD CONSTRAINT "MunicipiCompromis_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "MunicipiPleFragment" ADD COLUMN IF NOT EXISTS "speaker" TEXT;
