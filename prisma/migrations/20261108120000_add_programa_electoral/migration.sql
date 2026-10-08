-- Programa electoral dels espais municipals. Idempotent: es pot re-executar sense errors.

DO $$ BEGIN
  CREATE TYPE "ProgramaEstat" AS ENUM ('EN_PREPARACIO', 'EN_REVISIO', 'APROVAT', 'PUBLICAT', 'ARXIVAT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ProgramaPuntEstat" AS ENUM ('ESBORRANY', 'EN_DESENVOLUPAMENT', 'EN_REVISIO', 'APROVAT', 'DESCARTAT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PrioritatPrograma" AS ENUM ('ALTA', 'MITJANA', 'BAIXA');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "TipusElementPrograma" AS ENUM ('IDEA', 'ACTA', 'DEMANDA', 'DADA', 'OBJECTIU', 'INDICADOR', 'MESURA', 'ENTITAT', 'NOTICIA', 'POSICIO_RIVAL', 'VINCLE', 'RISC', 'ARGUMENT', 'MISSATGE', 'TASCA', 'NOTA');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ProgramaElementEstat" AS ENUM ('PENDENT', 'EN_CURS', 'ACCEPTAT', 'DESCARTAT');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "OrigenPrograma" AS ENUM ('MANUAL', 'IA', 'MCP', 'IMPORTAT', 'PLANTILLA');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ProgramaElectoral" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "eleccioAny" INTEGER NOT NULL,
    "titol" TEXT NOT NULL,
    "lema" TEXT,
    "estat" "ProgramaEstat" NOT NULL DEFAULT 'EN_PREPARACIO',
    "dataEleccions" TIMESTAMP(3),
    "capLlistaNom" TEXT,
    "textIntroduccio" TEXT,
    "resumExecutiu" TEXT,
    "dadesMunicipi" JSONB,
    "configuracio" JSONB,
    "analisiIA" JSONB,
    "analisiIAAt" TIMESTAMP(3),
    "aprovatAt" TIMESTAMP(3),
    "aprovatPer" TEXT,
    "publicatAt" TIMESTAMP(3),
    "creatPer" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramaElectoral_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProgramaEix" (
    "id" TEXT NOT NULL,
    "programaId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "color" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramaEix_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProgramaPunt" (
    "id" TEXT NOT NULL,
    "programaId" TEXT NOT NULL,
    "eixId" TEXT,
    "codi" TEXT,
    "titol" TEXT NOT NULL,
    "resum" TEXT,
    "estat" "ProgramaPuntEstat" NOT NULL DEFAULT 'ESBORRANY',
    "prioritat" "PrioritatPrograma" NOT NULL DEFAULT 'MITJANA',
    "responsableId" TEXT,
    "dataLimit" TIMESTAMP(3),
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "diagnosi" TEXT,
    "problema" TEXT,
    "missatgeClau" TEXT,
    "ambits" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "transversals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ods" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "textDefinitiu" TEXT,
    "textDefinitiuAt" TIMESTAMP(3),
    "versioDefinitiu" INTEGER NOT NULL DEFAULT 0,
    "aprovatAt" TIMESTAMP(3),
    "aprovatPer" TEXT,
    "completesa" INTEGER NOT NULL DEFAULT 0,
    "analisiIA" JSONB,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "embeddingAt" TIMESTAMP(3),
    "versio" INTEGER NOT NULL DEFAULT 1,
    "origen" "OrigenPrograma" NOT NULL DEFAULT 'MANUAL',
    "creatPer" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramaPunt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProgramaElement" (
    "id" TEXT NOT NULL,
    "programaId" TEXT NOT NULL,
    "puntId" TEXT,
    "puntIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tipus" "TipusElementPrograma" NOT NULL,
    "titol" TEXT NOT NULL,
    "contingut" TEXT,
    "dades" JSONB,
    "estat" "ProgramaElementEstat" NOT NULL DEFAULT 'PENDENT',
    "prioritat" "PrioritatPrograma",
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "data" TIMESTAMP(3),
    "assignatId" TEXT,
    "dataLimit" TIMESTAMP(3),
    "votants" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "parentId" TEXT,
    "vincleTipus" TEXT,
    "vincleId" TEXT,
    "fitxerNom" TEXT,
    "fitxerMime" TEXT,
    "fitxerMida" INTEGER,
    "rutaFisica" TEXT,
    "textExtret" TEXT,
    "confidencial" BOOLEAN NOT NULL DEFAULT false,
    "origen" "OrigenPrograma" NOT NULL DEFAULT 'MANUAL',
    "origenDetall" TEXT,
    "clientRef" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramaElement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProgramaComentari" (
    "id" TEXT NOT NULL,
    "puntId" TEXT NOT NULL,
    "elementId" TEXT,
    "autorId" TEXT,
    "text" TEXT NOT NULL,
    "esRevisio" BOOLEAN NOT NULL DEFAULT false,
    "resolt" BOOLEAN NOT NULL DEFAULT false,
    "resoltPer" TEXT,
    "resoltAt" TIMESTAMP(3),
    "origen" "OrigenPrograma" NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgramaComentari_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProgramaVersio" (
    "id" TEXT NOT NULL,
    "puntId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "snapshot" JSONB,
    "motiu" TEXT,
    "origen" "OrigenPrograma" NOT NULL DEFAULT 'MANUAL',
    "autorId" TEXT,
    "autorNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgramaVersio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProgramaActivitat" (
    "id" TEXT NOT NULL,
    "programaId" TEXT NOT NULL,
    "puntId" TEXT,
    "elementId" TEXT,
    "accio" TEXT NOT NULL,
    "detalls" JSONB,
    "via" "OrigenPrograma" NOT NULL DEFAULT 'MANUAL',
    "usuariId" TEXT,
    "usuariNom" TEXT,
    "clientNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgramaActivitat_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProgramaElectoral_estat_idx" ON "ProgramaElectoral"("estat");

CREATE UNIQUE INDEX IF NOT EXISTS "ProgramaElectoral_espaiId_eleccioAny_key" ON "ProgramaElectoral"("espaiId", "eleccioAny");

CREATE INDEX IF NOT EXISTS "ProgramaEix_programaId_ordre_idx" ON "ProgramaEix"("programaId", "ordre");

CREATE INDEX IF NOT EXISTS "ProgramaPunt_programaId_estat_idx" ON "ProgramaPunt"("programaId", "estat");

CREATE INDEX IF NOT EXISTS "ProgramaPunt_programaId_eixId_ordre_idx" ON "ProgramaPunt"("programaId", "eixId", "ordre");

CREATE INDEX IF NOT EXISTS "ProgramaPunt_responsableId_idx" ON "ProgramaPunt"("responsableId");

CREATE INDEX IF NOT EXISTS "ProgramaElement_puntId_tipus_estat_idx" ON "ProgramaElement"("puntId", "tipus", "estat");

CREATE INDEX IF NOT EXISTS "ProgramaElement_programaId_tipus_estat_idx" ON "ProgramaElement"("programaId", "tipus", "estat");

CREATE INDEX IF NOT EXISTS "ProgramaElement_assignatId_idx" ON "ProgramaElement"("assignatId");

CREATE INDEX IF NOT EXISTS "ProgramaElement_parentId_idx" ON "ProgramaElement"("parentId");

CREATE INDEX IF NOT EXISTS "ProgramaElement_vincleTipus_vincleId_idx" ON "ProgramaElement"("vincleTipus", "vincleId");

CREATE UNIQUE INDEX IF NOT EXISTS "ProgramaElement_programaId_clientRef_key" ON "ProgramaElement"("programaId", "clientRef");

CREATE INDEX IF NOT EXISTS "ProgramaComentari_puntId_createdAt_idx" ON "ProgramaComentari"("puntId", "createdAt");

CREATE INDEX IF NOT EXISTS "ProgramaComentari_elementId_idx" ON "ProgramaComentari"("elementId");

CREATE UNIQUE INDEX IF NOT EXISTS "ProgramaVersio_puntId_numero_key" ON "ProgramaVersio"("puntId", "numero");

CREATE INDEX IF NOT EXISTS "ProgramaActivitat_programaId_createdAt_idx" ON "ProgramaActivitat"("programaId", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "ProgramaActivitat_puntId_createdAt_idx" ON "ProgramaActivitat"("puntId", "createdAt" DESC);

DO $$ BEGIN
  ALTER TABLE "ProgramaElectoral" ADD CONSTRAINT "ProgramaElectoral_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaEix" ADD CONSTRAINT "ProgramaEix_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaElectoral"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaPunt" ADD CONSTRAINT "ProgramaPunt_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaElectoral"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaPunt" ADD CONSTRAINT "ProgramaPunt_eixId_fkey" FOREIGN KEY ("eixId") REFERENCES "ProgramaEix"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaPunt" ADD CONSTRAINT "ProgramaPunt_responsableId_fkey" FOREIGN KEY ("responsableId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaElement" ADD CONSTRAINT "ProgramaElement_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaElectoral"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaElement" ADD CONSTRAINT "ProgramaElement_puntId_fkey" FOREIGN KEY ("puntId") REFERENCES "ProgramaPunt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaElement" ADD CONSTRAINT "ProgramaElement_assignatId_fkey" FOREIGN KEY ("assignatId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaElement" ADD CONSTRAINT "ProgramaElement_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "ProgramaElement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaElement" ADD CONSTRAINT "ProgramaElement_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaComentari" ADD CONSTRAINT "ProgramaComentari_puntId_fkey" FOREIGN KEY ("puntId") REFERENCES "ProgramaPunt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaComentari" ADD CONSTRAINT "ProgramaComentari_elementId_fkey" FOREIGN KEY ("elementId") REFERENCES "ProgramaElement"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaComentari" ADD CONSTRAINT "ProgramaComentari_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaVersio" ADD CONSTRAINT "ProgramaVersio_puntId_fkey" FOREIGN KEY ("puntId") REFERENCES "ProgramaPunt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "ProgramaActivitat" ADD CONSTRAINT "ProgramaActivitat_programaId_fkey" FOREIGN KEY ("programaId") REFERENCES "ProgramaElectoral"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
