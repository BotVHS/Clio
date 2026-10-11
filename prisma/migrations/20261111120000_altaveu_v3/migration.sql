-- Altaveu v3 (docs/altaveu/v3-contracte.md §2): versions (F3), carpetes i etiquetes de mitjans (F7),
-- actius (LUT B4, fonts E11, Lottie E3, predefinits B10), comentaris (G1), aprovació (G2), enllaços de
-- revisió (G3), bloqueig suau (G4), calendari de publicació (G5), procedència (G6), preferències (F4)
-- i propostes de correcció de transcripció (A4).
-- Idempotent: es pot re-executar sense errors.

-- ─── Columnes noves ───────────────────────────────────────────────────────────

ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "aprovatPerId" TEXT;
ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "aprovatAt" TIMESTAMP(3);
ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "aprovatRevisio" INTEGER;
ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "bloqueigUsuariId" TEXT;
ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "bloqueigSessio" TEXT;
ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "bloqueigFins" TIMESTAMP(3);

ALTER TABLE "VideoRecurs" ADD COLUMN IF NOT EXISTS "etiquetes" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "VideoExport" ADD COLUMN IF NOT EXISTS "sequenciaId" TEXT;
ALTER TABLE "VideoExport" ADD COLUMN IF NOT EXISTS "lotId" TEXT;
ALTER TABLE "VideoExport" ADD COLUMN IF NOT EXISTS "procedencia" JSONB;
ALTER TABLE "VideoExport" ADD COLUMN IF NOT EXISTS "manifestPath" TEXT;

-- ─── Taules noves ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS "VideoProjecteVersio" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "revisio" INTEGER NOT NULL,
    "edicio" JSONB NOT NULL,
    "nom" TEXT,
    "automatica" BOOLEAN NOT NULL DEFAULT true,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoProjecteVersio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoCarpeta" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'CARPETA',
    "pareId" TEXT,
    "color" TEXT,
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "visibilitat" TEXT NOT NULL DEFAULT 'PRIVAT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoCarpeta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoCarpetaRecurs" (
    "carpetaId" TEXT NOT NULL,
    "recursId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoCarpetaRecurs_pkey" PRIMARY KEY ("carpetaId", "recursId")
);

CREATE TABLE IF NOT EXISTS "VideoActiu" (
    "id" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "marcaId" TEXT,
    "global" BOOLEAN NOT NULL DEFAULT false,
    "fitxerPath" TEXT,
    "mime" TEXT,
    "mida" INTEGER,
    "hash" TEXT,
    "dades" JSONB,
    "llicencia" TEXT,
    "autor" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoActiu_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoComentari" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "exportId" TEXT,
    "pareId" TEXT,
    "autorId" TEXT,
    "nomExtern" TEXT,
    "enllacId" TEXT,
    "sequenciaId" TEXT,
    "t" DOUBLE PRECISION NOT NULL,
    "tFi" DOUBLE PRECISION,
    "text" TEXT NOT NULL,
    "mencions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "resolt" BOOLEAN NOT NULL DEFAULT false,
    "resoltPerId" TEXT,
    "resoltAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoComentari_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoAprovacio" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "accio" TEXT NOT NULL,
    "estat" TEXT NOT NULL,
    "autorId" TEXT,
    "comentari" TEXT,
    "revisio" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoAprovacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoEnllacRevisio" (
    "id" TEXT NOT NULL,
    "exportId" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "nom" TEXT,
    "creatPerId" TEXT,
    "caducaAt" TIMESTAMP(3) NOT NULL,
    "revocatAt" TIMESTAMP(3),
    "permetComentaris" BOOLEAN NOT NULL DEFAULT true,
    "accessos" INTEGER NOT NULL DEFAULT 0,
    "darrerAccesAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoEnllacRevisio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoPublicacio" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "exportId" TEXT,
    "espaiMunicipalId" TEXT,
    "xarxa" TEXT NOT NULL,
    "dataHora" TIMESTAMP(3) NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'PLANIFICAT',
    "notes" TEXT,
    "url" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoPublicacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoConfiguracio" (
    "id" TEXT NOT NULL,
    "ambit" TEXT NOT NULL,
    "espaiMunicipalId" TEXT,
    "exigirAprovacio" BOOLEAN NOT NULL DEFAULT false,
    "dades" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoConfiguracio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoPreferencies" (
    "userId" TEXT NOT NULL,
    "dades" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "VideoPreferencies_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE IF NOT EXISTS "VideoCorreccioTranscripcio" (
    "id" TEXT NOT NULL,
    "recursId" TEXT NOT NULL,
    "projecteId" TEXT,
    "origenTipus" TEXT NOT NULL,
    "origenRef" TEXT,
    "correccions" JSONB NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'PROPOSADA',
    "autorId" TEXT,
    "revisatPer" TEXT,
    "revisatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VideoCorreccioTranscripcio_pkey" PRIMARY KEY ("id")
);

-- ─── Índexs ───────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS "VideoProjecteVersio_projecteId_createdAt_idx" ON "VideoProjecteVersio"("projecteId", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoCarpeta_propietariId_idx" ON "VideoCarpeta"("propietariId");
CREATE INDEX IF NOT EXISTS "VideoCarpeta_espaiMunicipalId_idx" ON "VideoCarpeta"("espaiMunicipalId");
CREATE INDEX IF NOT EXISTS "VideoCarpeta_pareId_idx" ON "VideoCarpeta"("pareId");
CREATE INDEX IF NOT EXISTS "VideoCarpetaRecurs_recursId_idx" ON "VideoCarpetaRecurs"("recursId");
CREATE INDEX IF NOT EXISTS "VideoActiu_tipus_propietariId_idx" ON "VideoActiu"("tipus", "propietariId");
CREATE INDEX IF NOT EXISTS "VideoActiu_espaiMunicipalId_tipus_idx" ON "VideoActiu"("espaiMunicipalId", "tipus");
CREATE INDEX IF NOT EXISTS "VideoActiu_marcaId_idx" ON "VideoActiu"("marcaId");
CREATE INDEX IF NOT EXISTS "VideoActiu_hash_idx" ON "VideoActiu"("hash");
CREATE INDEX IF NOT EXISTS "VideoComentari_projecteId_createdAt_idx" ON "VideoComentari"("projecteId", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoComentari_exportId_idx" ON "VideoComentari"("exportId");
CREATE INDEX IF NOT EXISTS "VideoComentari_pareId_idx" ON "VideoComentari"("pareId");
CREATE INDEX IF NOT EXISTS "VideoAprovacio_projecteId_createdAt_idx" ON "VideoAprovacio"("projecteId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "VideoEnllacRevisio_tokenHash_key" ON "VideoEnllacRevisio"("tokenHash");
CREATE INDEX IF NOT EXISTS "VideoEnllacRevisio_projecteId_idx" ON "VideoEnllacRevisio"("projecteId");
CREATE INDEX IF NOT EXISTS "VideoEnllacRevisio_exportId_idx" ON "VideoEnllacRevisio"("exportId");
CREATE INDEX IF NOT EXISTS "VideoPublicacio_dataHora_idx" ON "VideoPublicacio"("dataHora");
CREATE INDEX IF NOT EXISTS "VideoPublicacio_projecteId_idx" ON "VideoPublicacio"("projecteId");
CREATE INDEX IF NOT EXISTS "VideoPublicacio_espaiMunicipalId_dataHora_idx" ON "VideoPublicacio"("espaiMunicipalId", "dataHora");
CREATE UNIQUE INDEX IF NOT EXISTS "VideoConfiguracio_espaiMunicipalId_key" ON "VideoConfiguracio"("espaiMunicipalId");
CREATE INDEX IF NOT EXISTS "VideoCorreccioTranscripcio_recursId_idx" ON "VideoCorreccioTranscripcio"("recursId");
CREATE INDEX IF NOT EXISTS "VideoCorreccioTranscripcio_estat_createdAt_idx" ON "VideoCorreccioTranscripcio"("estat", "createdAt");

-- ─── Claus foranes ────────────────────────────────────────────────────────────

DO $$ BEGIN
  ALTER TABLE "VideoProjecteVersio" ADD CONSTRAINT "VideoProjecteVersio_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "VideoProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoCarpeta" ADD CONSTRAINT "VideoCarpeta_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoCarpetaRecurs" ADD CONSTRAINT "VideoCarpetaRecurs_carpetaId_fkey" FOREIGN KEY ("carpetaId") REFERENCES "VideoCarpeta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoCarpetaRecurs" ADD CONSTRAINT "VideoCarpetaRecurs_recursId_fkey" FOREIGN KEY ("recursId") REFERENCES "VideoRecurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoActiu" ADD CONSTRAINT "VideoActiu_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoComentari" ADD CONSTRAINT "VideoComentari_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "VideoProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoComentari" ADD CONSTRAINT "VideoComentari_exportId_fkey" FOREIGN KEY ("exportId") REFERENCES "VideoExport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoComentari" ADD CONSTRAINT "VideoComentari_enllacId_fkey" FOREIGN KEY ("enllacId") REFERENCES "VideoEnllacRevisio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoAprovacio" ADD CONSTRAINT "VideoAprovacio_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "VideoProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoEnllacRevisio" ADD CONSTRAINT "VideoEnllacRevisio_exportId_fkey" FOREIGN KEY ("exportId") REFERENCES "VideoExport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoPublicacio" ADD CONSTRAINT "VideoPublicacio_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "VideoProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoPublicacio" ADD CONSTRAINT "VideoPublicacio_exportId_fkey" FOREIGN KEY ("exportId") REFERENCES "VideoExport"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoPublicacio" ADD CONSTRAINT "VideoPublicacio_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "VideoConfiguracio" ADD CONSTRAINT "VideoConfiguracio_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
