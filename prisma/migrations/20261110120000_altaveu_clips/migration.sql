-- Altaveu: clips de vídeo dels plens per a xarxes socials (MunicipiClip, MunicipiClipExport)
-- i temps per paraula de les transcripcions (MunicipiPleParaules).
-- Idempotent: es pot re-executar sense errors.

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'ALTAVEU';

CREATE TABLE IF NOT EXISTS "MunicipiClip" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "pleId" TEXT NOT NULL,
    "autorId" TEXT,
    "editorId" TEXT,
    "titol" TEXT,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "fase" TEXT,
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "origenTipus" TEXT NOT NULL DEFAULT 'TORN',
    "origenInici" DOUBLE PRECISION NOT NULL,
    "origenFi" DOUBLE PRECISION NOT NULL,
    "origenRef" TEXT,
    "regidorId" TEXT,
    "tallInici" DOUBLE PRECISION NOT NULL,
    "tallFi" DOUBLE PRECISION NOT NULL,
    "duradaSegons" DOUBLE PRECISION NOT NULL,
    "fontInici" DOUBLE PRECISION,
    "fontFi" DOUBLE PRECISION,
    "fontPath" TEXT,
    "proxyPath" TEXT,
    "fontMida" INTEGER,
    "proxyMida" INTEGER,
    "fontAmplada" INTEGER,
    "fontAlcada" INTEGER,
    "fontFps" DOUBLE PRECISION,
    "spritePath" TEXT,
    "spriteMeta" JSONB,
    "onaPath" TEXT,
    "posterPath" TEXT,
    "plans" JSONB,
    "fontFormat" TEXT,
    "edicio" JSONB NOT NULL,
    "revisio" INTEGER NOT NULL DEFAULT 0,
    "editatAt" TIMESTAMP(3),
    "exportarEnLlest" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MunicipiClip_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiClipExport" (
    "id" TEXT NOT NULL,
    "clipId" TEXT NOT NULL,
    "autorId" TEXT,
    "format" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "fase" TEXT,
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "edicioHash" TEXT NOT NULL,
    "edicio" JSONB NOT NULL,
    "path" TEXT,
    "srtPath" TEXT,
    "posterPath" TEXT,
    "mida" INTEGER,
    "durada" DOUBLE PRECISION,
    "amplada" INTEGER,
    "alcada" INTEGER,
    "renderMs" INTEGER,
    "descarregues" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completatAt" TIMESTAMP(3),

    CONSTRAINT "MunicipiClipExport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiPleParaules" (
    "pleId" TEXT NOT NULL,
    "dades" JSONB NOT NULL,
    "font" TEXT NOT NULL DEFAULT 'runpod',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MunicipiPleParaules_pkey" PRIMARY KEY ("pleId")
);

CREATE INDEX IF NOT EXISTS "MunicipiClip_espaiId_estat_idx" ON "MunicipiClip"("espaiId", "estat");
CREATE INDEX IF NOT EXISTS "MunicipiClip_espaiId_createdAt_idx" ON "MunicipiClip"("espaiId", "createdAt");
CREATE INDEX IF NOT EXISTS "MunicipiClip_pleId_idx" ON "MunicipiClip"("pleId");
CREATE INDEX IF NOT EXISTS "MunicipiClip_estat_updatedAt_idx" ON "MunicipiClip"("estat", "updatedAt");
CREATE INDEX IF NOT EXISTS "MunicipiClipExport_clipId_format_idx" ON "MunicipiClipExport"("clipId", "format");
CREATE INDEX IF NOT EXISTS "MunicipiClipExport_estat_createdAt_idx" ON "MunicipiClipExport"("estat", "createdAt");

DO $$ BEGIN
  ALTER TABLE "MunicipiClip" ADD CONSTRAINT "MunicipiClip_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiClip" ADD CONSTRAINT "MunicipiClip_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiClip" ADD CONSTRAINT "MunicipiClip_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiClipExport" ADD CONSTRAINT "MunicipiClipExport_clipId_fkey" FOREIGN KEY ("clipId") REFERENCES "MunicipiClip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiClipExport" ADD CONSTRAINT "MunicipiClipExport_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiPleParaules" ADD CONSTRAINT "MunicipiPleParaules_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
