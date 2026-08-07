-- =========================
-- PRISMA AUTO UNLOCK (P3009 FIX)
-- =========================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "_prisma_migrations"
    WHERE migration_name = '20260411000000_drivenode_rutafisica_unique_composite_idx'
      AND finished_at IS NULL
  ) THEN

    UPDATE "_prisma_migrations"
    SET rolled_back_at = NOW(),
        finished_at = NOW()
    WHERE migration_name = '20260411000000_drivenode_rutafisica_unique_composite_idx';

  END IF;
END $$;

DO $$
BEGIN
  -- Mark as applied (not rolled-back) so Prisma skips it.
  -- The Comarca/Municipi tables already exist from 20260418_add_comarca_municipi.
  -- The migration SQL uses bare CREATE TABLE (no IF NOT EXISTS), so re-applying fails.
  UPDATE "_prisma_migrations"
  SET finished_at = NOW()
  WHERE migration_name = '20260419_add_comarca_municipi'
    AND finished_at IS NULL
    AND rolled_back_at IS NULL;
END $$;

-- Extension (needed for gen_random_uuid)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================
-- ENUM TYPES
-- =========================

DO $$ BEGIN
  CREATE TYPE "LogOutcome" AS ENUM ('SUCCESS', 'FAILURE', 'ERROR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "LogSeverity" AS ENUM ('DEBUG', 'INFO', 'WARN', 'ERROR', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AlertColor" AS ENUM ('YELLOW', 'GREEN', 'RED', 'BLUE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AlertType" AS ENUM ('BANNER', 'MODAL', 'TOAST');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AlertTarget" AS ENUM ('ALL', 'SPECIFIC');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AlertFrequency" AS ENUM ('ONCE', 'ALWAYS', 'SCHEDULED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "PlataformaSocial" AS ENUM ('TIKTOK', 'TWITTER', 'INSTAGRAM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "SentimentPost" AS ENUM ('POSITIU', 'NEGATIU', 'NEUTRE', 'MIXT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AnalisiEstat" AS ENUM ('PENDENT', 'PROCESSANT', 'COMPLETAT', 'ERROR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DriveNodeType" AS ENUM ('FITXER', 'CARPETA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DriveProcessingEstat" AS ENUM ('NO_PROCESSAT', 'PROCESSANT', 'PROCESSAT', 'ERROR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DriveShareTipus" AS ENUM ('PUBLIC', 'USER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =========================
-- TABLES
-- =========================

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id" TEXT PRIMARY KEY,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" TEXT,
  "userEmail" TEXT,
  "sessionId" TEXT,
  "action" TEXT NOT NULL,
  "resource" TEXT NOT NULL,
  "resourceId" TEXT,
  "details" JSONB,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "outcome" "LogOutcome" NOT NULL DEFAULT 'SUCCESS',
  "severity" "LogSeverity" NOT NULL DEFAULT 'INFO'
);

CREATE TABLE IF NOT EXISTS "ParlamentPerson" (
  "id" TEXT PRIMARY KEY,
  "nom" TEXT NOT NULL,
  "codiPersona" TEXT NOT NULL,
  "nomCerca" TEXT NOT NULL DEFAULT '',
  "actiu" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Alert" (
  "id" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "color" "AlertColor" NOT NULL DEFAULT 'YELLOW',
  "type" "AlertType" NOT NULL DEFAULT 'BANNER',
  "target" "AlertTarget" NOT NULL DEFAULT 'ALL',
  "targetUsers" TEXT[] NOT NULL DEFAULT '{}',
  "frequency" "AlertFrequency" NOT NULL DEFAULT 'ONCE',
  "showFrom" TIMESTAMP(3),
  "showUntil" TIMESTAMP(3),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "CompteSocial" (
  "id" TEXT PRIMARY KEY,
  "nom" TEXT NOT NULL,
  "plataforma" "PlataformaSocial" NOT NULL,
  "handle" TEXT NOT NULL,
  "urlPerfil" TEXT,
  "actiu" BOOLEAN NOT NULL DEFAULT true,
  "creatPer" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "PostSocial" (
  "id" TEXT PRIMARY KEY,
  "compteId" TEXT NOT NULL,
  "registratPer" TEXT NOT NULL,
  "dataPublicacio" TIMESTAMP(3) NOT NULL,
  "textPost" TEXT,
  "imatgesUrl" TEXT[] NOT NULL DEFAULT '{}',
  "videoUrl" TEXT,
  "metadades" JSONB,
  "analisiEstat" "AnalisiEstat" NOT NULL DEFAULT 'PENDENT',
  "sentiment" "SentimentPost",
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostSocial_compteId_fkey"
    FOREIGN KEY ("compteId") REFERENCES "CompteSocial"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveNode" (
  "id" TEXT PRIMARY KEY,
  "nom" TEXT NOT NULL,
  "tipus" "DriveNodeType" NOT NULL,
  "ownerId" TEXT,
  "parentId" TEXT,
  CONSTRAINT "DriveNode_parentId_fkey"
    FOREIGN KEY ("parentId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveVersion" (
  "id" TEXT PRIMARY KEY,
  "nodeId" TEXT NOT NULL,
  CONSTRAINT "DriveVersion_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveComentari" (
  "id" TEXT PRIMARY KEY,
  "nodeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "DriveComentari_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveShare" (
  "id" TEXT PRIMARY KEY,
  "nodeId" TEXT NOT NULL,
  "tipus" "DriveShareTipus" NOT NULL,
  "userId" TEXT,
  "token" TEXT UNIQUE DEFAULT gen_random_uuid()::text,
  CONSTRAINT "DriveShare_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

-- =========================
-- INSTITUCIONS / DIPUTACIONS
-- =========================

CREATE TABLE IF NOT EXISTS "Diputacio" (
  "id" TEXT PRIMARY KEY,
  "slug" TEXT NOT NULL UNIQUE,
  "nom" TEXT NOT NULL,
  "codiEns" TEXT,
  "poblacio" INTEGER,
  "colorPrimari" TEXT,
  "urlTransparencia" TEXT,
  "urlDadesObertes" TEXT,
  "urlPscp" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "DiputacioCarrec" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT NOT NULL,
  "nom" TEXT NOT NULL,
  "grupPolitic" TEXT,
  "carrec" TEXT,
  "areaDelegada" TEXT,
  "dedicacio" TEXT,
  "contacte" JSONB,
  "actiu" BOOLEAN NOT NULL DEFAULT true,
  "mandatInici" TIMESTAMP(3),
  "mandatFi" TIMESTAMP(3),
  "autorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioCarrec_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE,
  CONSTRAINT "DiputacioCarrec_autorId_fkey"
    FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS "DiputacioRetribucio" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT NOT NULL,
  "any" INTEGER NOT NULL,
  "nom" TEXT NOT NULL,
  "grupPolitic" TEXT,
  "carrec" TEXT,
  "regimDedicacio" TEXT,
  "importAnualBrut" DECIMAL(65,30),
  "dietaPerSessio" DECIMAL(65,30),
  "fontUrl" TEXT,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioRetribucio_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DiputacioPressupost" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT NOT NULL,
  "anyExercici" INTEGER NOT NULL,
  "classificacioTipus" TEXT NOT NULL,
  "classificacioCodi" TEXT,
  "concepte" TEXT,
  "import" DECIMAL(65,30) NOT NULL,
  "fontUrl" TEXT,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioPressupost_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DiputacioLicitacio" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT NOT NULL,
  "expedient" TEXT,
  "objecte" TEXT NOT NULL,
  "adjudicatari" TEXT,
  "importAdjudicacio" DECIMAL(65,30),
  "dataPublicacio" TIMESTAMP(3),
  "dataAdjudicacio" TIMESTAMP(3),
  "estat" TEXT,
  "url" TEXT,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioLicitacio_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DiputacioActa" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT NOT NULL,
  "organ" TEXT NOT NULL,
  "data" TIMESTAMP(3) NOT NULL,
  "titol" TEXT,
  "pdfUrl" TEXT,
  "textExtret" TEXT,
  "resum" TEXT,
  "embedding" JSONB,
  "embeddingModel" TEXT,
  "embeddingAt" TIMESTAMP(3),
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioActa_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DiputacioAgendaEntry" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT NOT NULL,
  "persona" TEXT NOT NULL,
  "data" TIMESTAMP(3) NOT NULL,
  "horaInici" TEXT,
  "activitat" TEXT NOT NULL,
  "lloc" TEXT,
  "font" TEXT NOT NULL,
  "externalId" TEXT,
  "autorId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioAgendaEntry_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE,
  CONSTRAINT "DiputacioAgendaEntry_autorId_fkey"
    FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "DiputacioSyncLog" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT,
  "dataset" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "itemsCreats" INTEGER NOT NULL DEFAULT 0,
  "itemsActualitzats" INTEGER NOT NULL DEFAULT 0,
  "error" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "DiputacioSyncLog_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DiputacioAnalisi" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT NOT NULL,
  "anyExercici" INTEGER NOT NULL,
  "resultat" JSONB NOT NULL,
  "generatPer" TEXT,
  "generatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioAnalisi_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DiputacioIAQuery" (
  "id" TEXT PRIMARY KEY,
  "diputacioId" TEXT,
  "userId" TEXT NOT NULL,
  "pregunta" TEXT NOT NULL,
  "resposta" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DiputacioIAQuery_diputacioId_fkey"
    FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE SET NULL,
  CONSTRAINT "DiputacioIAQuery_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT
);

-- =========================
-- SAFE ALTERS
-- =========================

ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "DriveNode"
ADD COLUMN IF NOT EXISTS "color" TEXT;

ALTER TABLE "DriveShare"
ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);

-- =========================
-- INDEXES (PRISMA SAFE)
-- =========================

CREATE INDEX IF NOT EXISTS "DriveNode_ownerId_parentId_idx"
ON "DriveNode"("ownerId", "parentId");

CREATE UNIQUE INDEX IF NOT EXISTS "DriveNode_rutaFisica_key"
ON "DriveNode"("rutaFisica")
WHERE "rutaFisica" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "DiputacioCarrec_diputacioId_idx"
ON "DiputacioCarrec"("diputacioId");

CREATE INDEX IF NOT EXISTS "DiputacioRetribucio_diputacioId_any_idx"
ON "DiputacioRetribucio"("diputacioId", "any");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioRetribucio_diputacioId_any_nom_key"
ON "DiputacioRetribucio"("diputacioId", "any", "nom");

CREATE INDEX IF NOT EXISTS "DiputacioPressupost_diputacioId_anyExercici_idx"
ON "DiputacioPressupost"("diputacioId", "anyExercici");

CREATE INDEX IF NOT EXISTS "DiputacioLicitacio_diputacioId_dataPublicacio_idx"
ON "DiputacioLicitacio"("diputacioId", "dataPublicacio");

CREATE INDEX IF NOT EXISTS "DiputacioActa_diputacioId_data_idx"
ON "DiputacioActa"("diputacioId", "data");

CREATE INDEX IF NOT EXISTS "DiputacioAgendaEntry_diputacioId_data_idx"
ON "DiputacioAgendaEntry"("diputacioId", "data");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioAgendaEntry_diputacioId_externalId_key"
ON "DiputacioAgendaEntry"("diputacioId", "externalId");

CREATE INDEX IF NOT EXISTS "DiputacioSyncLog_diputacioId_dataset_idx"
ON "DiputacioSyncLog"("diputacioId", "dataset");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioAnalisi_diputacioId_anyExercici_key"
ON "DiputacioAnalisi"("diputacioId", "anyExercici");

CREATE INDEX IF NOT EXISTS "DiputacioIAQuery_diputacioId_idx"
ON "DiputacioIAQuery"("diputacioId");

-- =========================
-- CLEANUP: BUIDAR JOVENT (duplicats)
-- =========================

TRUNCATE TABLE "MilitantJove", "JoventImportLog" RESTART IDENTITY CASCADE;
