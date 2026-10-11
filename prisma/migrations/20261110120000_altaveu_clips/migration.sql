-- Altaveu v2 (docs/altaveu/v2-pla.md §4): projectes de vídeo multipista (VideoProjecte,
-- VideoProjecteMembre, VideoProjecteRecurs), recursos (VideoRecurs), exportacions (VideoExport),
-- marques (VideoMarca) i plantilles (VideoPlantilla), i temps per paraula de les
-- transcripcions dels plens (MunicipiPleParaules).
-- Reescriu la versió V1 d'aquesta migració (MunicipiClip, MunicipiClipExport), que no es va
-- desplegar: si una BD local la té aplicada, cal `prisma migrate reset` (o esborrar-ne les
-- taules i la fila de _prisma_migrations).
-- Idempotent: es pot re-executar sense errors.

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'ALTAVEU';

-- Restes de la V1 (només BD de desenvolupament)
DROP TABLE IF EXISTS "MunicipiClipExport";
DROP TABLE IF EXISTS "MunicipiClip";

CREATE TABLE IF NOT EXISTS "VideoProjecte" (
    "id" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT,
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "visibilitat" TEXT NOT NULL DEFAULT 'PRIVAT',
    "estat" TEXT NOT NULL DEFAULT 'ESBORRANY',
    "origenTipus" TEXT NOT NULL DEFAULT 'MANUAL',
    "origenRef" TEXT,
    "pleId" TEXT,
    "regidorId" TEXT,
    "edicio" JSONB NOT NULL,
    "revisio" INTEGER NOT NULL DEFAULT 0,
    "editorId" TEXT,
    "editatAt" TIMESTAMP(3),
    "formatPrincipal" TEXT NOT NULL DEFAULT '9:16',
    "duradaSegons" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "posterPath" TEXT,
    "marcaId" TEXT,
    "plantillaId" TEXT,
    "exportarEnLlest" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoProjecte_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoProjecteMembre" (
    "projecteId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rol" TEXT NOT NULL DEFAULT 'EDITOR',
    "afegitPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VideoProjecteMembre_pkey" PRIMARY KEY ("projecteId","userId")
);

CREATE TABLE IF NOT EXISTS "VideoProjecteRecurs" (
    "projecteId" TEXT NOT NULL,
    "recursId" TEXT NOT NULL,

    CONSTRAINT "VideoProjecteRecurs_pkey" PRIMARY KEY ("projecteId","recursId")
);

CREATE TABLE IF NOT EXISTS "VideoRecurs" (
    "id" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "espaiParlamentId" TEXT,
    "visibilitat" TEXT NOT NULL DEFAULT 'PRIVAT',
    "origenTipus" TEXT NOT NULL,
    "origenRef" TEXT,
    "origenInici" DOUBLE PRECISION,
    "origenFi" DOUBLE PRECISION,
    "origenMeta" JSONB,
    "pleId" TEXT,
    "sessioVideoId" TEXT,
    "hashOrigen" TEXT,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "fase" TEXT,
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "durada" DOUBLE PRECISION,
    "amplada" INTEGER,
    "alcada" INTEGER,
    "fps" DOUBLE PRECISION,
    "teVideo" BOOLEAN NOT NULL DEFAULT false,
    "teAudio" BOOLEAN NOT NULL DEFAULT false,
    "fitxerOffset" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fitxerRevisio" INTEGER NOT NULL DEFAULT 0,
    "fontPath" TEXT,
    "proxyPath" TEXT,
    "proxyMobilPath" TEXT,
    "spritePath" TEXT,
    "spriteMeta" JSONB,
    "onaPath" TEXT,
    "posterPath" TEXT,
    "plans" JSONB,
    "parla" JSONB,
    "transcripcio" JSONB,
    "mida" BIGINT,
    "usatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoRecurs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoExport" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "autorId" TEXT,
    "format" TEXT NOT NULL,
    "preset" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'FINAL',
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "fase" TEXT,
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "edicioHash" TEXT NOT NULL,
    "edicio" JSONB NOT NULL,
    "recursosRevisio" JSONB NOT NULL,
    "path" TEXT,
    "srtPath" TEXT,
    "posterPath" TEXT,
    "capitols" JSONB,
    "mida" INTEGER,
    "durada" DOUBLE PRECISION,
    "amplada" INTEGER,
    "alcada" INTEGER,
    "renderMs" INTEGER,
    "descarregues" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completatAt" TIMESTAMP(3),

    CONSTRAINT "VideoExport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoMarca" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "global" BOOLEAN NOT NULL DEFAULT false,
    "dades" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoMarca_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "VideoPlantilla" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "global" BOOLEAN NOT NULL DEFAULT false,
    "formatPrincipal" TEXT NOT NULL,
    "edicio" JSONB NOT NULL,
    "posterPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VideoPlantilla_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiPleParaules" (
    "pleId" TEXT NOT NULL,
    "dades" JSONB NOT NULL,
    "font" TEXT NOT NULL DEFAULT 'runpod',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MunicipiPleParaules_pkey" PRIMARY KEY ("pleId")
);

CREATE INDEX IF NOT EXISTS "VideoProjecte_propietariId_updatedAt_idx" ON "VideoProjecte"("propietariId", "updatedAt");
CREATE INDEX IF NOT EXISTS "VideoProjecte_espaiMunicipalId_updatedAt_idx" ON "VideoProjecte"("espaiMunicipalId", "updatedAt");
CREATE INDEX IF NOT EXISTS "VideoProjecte_visibilitat_updatedAt_idx" ON "VideoProjecte"("visibilitat", "updatedAt");
CREATE INDEX IF NOT EXISTS "VideoProjecte_pleId_idx" ON "VideoProjecte"("pleId");
CREATE INDEX IF NOT EXISTS "VideoProjecteMembre_userId_idx" ON "VideoProjecteMembre"("userId");
CREATE INDEX IF NOT EXISTS "VideoProjecteRecurs_recursId_idx" ON "VideoProjecteRecurs"("recursId");
CREATE INDEX IF NOT EXISTS "VideoRecurs_propietariId_createdAt_idx" ON "VideoRecurs"("propietariId", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoRecurs_espaiMunicipalId_createdAt_idx" ON "VideoRecurs"("espaiMunicipalId", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoRecurs_estat_updatedAt_idx" ON "VideoRecurs"("estat", "updatedAt");
CREATE INDEX IF NOT EXISTS "VideoRecurs_origenTipus_origenRef_idx" ON "VideoRecurs"("origenTipus", "origenRef");
CREATE INDEX IF NOT EXISTS "VideoRecurs_hashOrigen_idx" ON "VideoRecurs"("hashOrigen");
CREATE INDEX IF NOT EXISTS "VideoExport_projecteId_format_idx" ON "VideoExport"("projecteId", "format");
CREATE INDEX IF NOT EXISTS "VideoExport_estat_createdAt_idx" ON "VideoExport"("estat", "createdAt");
CREATE INDEX IF NOT EXISTS "VideoMarca_espaiMunicipalId_idx" ON "VideoMarca"("espaiMunicipalId");
CREATE INDEX IF NOT EXISTS "VideoPlantilla_espaiMunicipalId_idx" ON "VideoPlantilla"("espaiMunicipalId");

DO $$ BEGIN
  ALTER TABLE "VideoProjecte" ADD CONSTRAINT "VideoProjecte_propietariId_fkey" FOREIGN KEY ("propietariId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoProjecte" ADD CONSTRAINT "VideoProjecte_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoProjecte" ADD CONSTRAINT "VideoProjecte_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoProjecte" ADD CONSTRAINT "VideoProjecte_marcaId_fkey" FOREIGN KEY ("marcaId") REFERENCES "VideoMarca"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoProjecteMembre" ADD CONSTRAINT "VideoProjecteMembre_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "VideoProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoProjecteMembre" ADD CONSTRAINT "VideoProjecteMembre_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoProjecteRecurs" ADD CONSTRAINT "VideoProjecteRecurs_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "VideoProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoProjecteRecurs" ADD CONSTRAINT "VideoProjecteRecurs_recursId_fkey" FOREIGN KEY ("recursId") REFERENCES "VideoRecurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoRecurs" ADD CONSTRAINT "VideoRecurs_propietariId_fkey" FOREIGN KEY ("propietariId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoRecurs" ADD CONSTRAINT "VideoRecurs_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoRecurs" ADD CONSTRAINT "VideoRecurs_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoExport" ADD CONSTRAINT "VideoExport_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "VideoProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoExport" ADD CONSTRAINT "VideoExport_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoMarca" ADD CONSTRAINT "VideoMarca_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "VideoPlantilla" ADD CONSTRAINT "VideoPlantilla_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiPleParaules" ADD CONSTRAINT "MunicipiPleParaules_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
