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
        finished_at    = NOW()
    WHERE migration_name = '20260411000000_drivenode_rutafisica_unique_composite_idx';
  END IF;
END $$;

DO $$
BEGIN
  -- Mark as applied so Prisma skips it.
  -- Comarca/Municipi tables already exist; the original migration used bare CREATE TABLE.
  UPDATE "_prisma_migrations"
  SET finished_at = NOW()
  WHERE migration_name = '20260419_add_comarca_municipi'
    AND finished_at    IS NULL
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

-- Jovent enums
DO $$ BEGIN
  CREATE TYPE "MilitantEstat" AS ENUM ('ACTIU', 'BAIXA', 'SUSPES');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "NivellActivitat" AS ENUM ('MOLT_ACTIU', 'ACTIU', 'POC_ACTIU', 'INACTIU');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "PotencialPolitic" AS ENUM ('ALT', 'MIG', 'BAIX', 'NO_VALORAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "RolJovent" AS ENUM ('ASSESSOR_GENERAL', 'CAP_TERRITORIAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "TerritoriJovent" AS ENUM ('BCN', 'CENTRAL', 'GIRONA', 'TARRAGONA', 'EBRE', 'PONENT', 'PIRINEU');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- =========================
-- TABLES
-- =========================

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id"         TEXT PRIMARY KEY,
  "timestamp"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId"     TEXT,
  "userEmail"  TEXT,
  "sessionId"  TEXT,
  "action"     TEXT NOT NULL,
  "resource"   TEXT NOT NULL,
  "resourceId" TEXT,
  "details"    JSONB,
  "ipAddress"  TEXT,
  "userAgent"  TEXT,
  "outcome"    "LogOutcome"  NOT NULL DEFAULT 'SUCCESS',
  "severity"   "LogSeverity" NOT NULL DEFAULT 'INFO'
);

CREATE TABLE IF NOT EXISTS "ParlamentPerson" (
  "id"          TEXT PRIMARY KEY,
  "nom"         TEXT NOT NULL,
  "codiPersona" TEXT NOT NULL,
  "nomCerca"    TEXT NOT NULL DEFAULT '',
  "actiu"       BOOLEAN NOT NULL DEFAULT true,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Alert" (
  "id"          TEXT PRIMARY KEY,
  "title"       TEXT NOT NULL,
  "message"     TEXT NOT NULL,
  "color"       "AlertColor"     NOT NULL DEFAULT 'YELLOW',
  "type"        "AlertType"      NOT NULL DEFAULT 'BANNER',
  "target"      "AlertTarget"    NOT NULL DEFAULT 'ALL',
  "targetUsers" TEXT[]           NOT NULL DEFAULT '{}',
  "frequency"   "AlertFrequency" NOT NULL DEFAULT 'ONCE',
  "showFrom"    TIMESTAMP(3),
  "showUntil"   TIMESTAMP(3),
  "active"      BOOLEAN NOT NULL DEFAULT true,
  "createdBy"   TEXT NOT NULL,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "AlertDismissal" (
  "id"      TEXT PRIMARY KEY,
  "alertId" TEXT         NOT NULL,
  "userId"  TEXT         NOT NULL,
  "seenAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("alertId", "userId"),
  CONSTRAINT "AlertDismissal_alertId_fkey"
    FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "AlertDismissal_alertId_idx" ON "AlertDismissal"("alertId");
CREATE INDEX IF NOT EXISTS "AlertDismissal_userId_idx"  ON "AlertDismissal"("userId");

CREATE TABLE IF NOT EXISTS "CompteSocial" (
  "id"         TEXT PRIMARY KEY,
  "nom"        TEXT NOT NULL,
  "plataforma" "PlataformaSocial" NOT NULL,
  "handle"     TEXT NOT NULL,
  "urlPerfil"  TEXT,
  "actiu"      BOOLEAN NOT NULL DEFAULT true,
  "creatPer"   TEXT NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "PostSocial" (
  "id"              TEXT PRIMARY KEY,
  "compteId"        TEXT NOT NULL,
  "registratPer"    TEXT NOT NULL,
  "dataPublicacio"  TIMESTAMP(3) NOT NULL,
  "textPost"        TEXT,
  "imatgesUrl"      TEXT[] NOT NULL DEFAULT '{}',
  "videoUrl"        TEXT,
  "metadades"       JSONB,
  "analisiEstat"    "AnalisiEstat" NOT NULL DEFAULT 'PENDENT',
  "sentiment"       "SentimentPost",
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostSocial_compteId_fkey"
    FOREIGN KEY ("compteId") REFERENCES "CompteSocial"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveNode" (
  "id"       TEXT PRIMARY KEY,
  "nom"      TEXT NOT NULL,
  "tipus"    "DriveNodeType" NOT NULL,
  "ownerId"  TEXT,
  "parentId" TEXT,
  CONSTRAINT "DriveNode_parentId_fkey"
    FOREIGN KEY ("parentId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveVersion" (
  "id"     TEXT PRIMARY KEY,
  "nodeId" TEXT NOT NULL,
  CONSTRAINT "DriveVersion_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveComentari" (
  "id"     TEXT PRIMARY KEY,
  "nodeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "DriveComentari_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveShare" (
  "id"     TEXT PRIMARY KEY,
  "nodeId" TEXT NOT NULL,
  "tipus"  "DriveShareTipus" NOT NULL,
  "userId" TEXT,
  "token"  TEXT UNIQUE DEFAULT gen_random_uuid()::text,
  CONSTRAINT "DriveShare_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);

-- ── Jovent ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS "JoventResponsable" (
  "id"        TEXT PRIMARY KEY,
  "userId"    TEXT NOT NULL UNIQUE,
  "rol"       "RolJovent"       NOT NULL,
  "territori" "TerritoriJovent",
  "actiu"     BOOLEAN           NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JoventResponsable_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "MilitantJove" (
  "id"            TEXT PRIMARY KEY,
  "nom"           TEXT             NOT NULL,
  "dataNaix"      TIMESTAMP(3)     NOT NULL,
  "municipi"      TEXT             NOT NULL,
  "comarca"       TEXT             NOT NULL,
  "territori"     "TerritoriJovent" NOT NULL,
  "dataAlta"      TIMESTAMP(3)     NOT NULL,
  "estat"         "MilitantEstat"   NOT NULL DEFAULT 'ACTIU',
  "activitat"     "NivellActivitat" NOT NULL DEFAULT 'ACTIU',
  "potencial"     "PotencialPolitic" NOT NULL DEFAULT 'NO_VALORAT',
  "etiquetes"     TEXT[]           NOT NULL DEFAULT '{}',
  "telefon"       TEXT,
  "emailContacte" TEXT,
  "createdAt"     TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "creatPer"      TEXT
);

CREATE TABLE IF NOT EXISTS "JoventNota" (
  "id"         TEXT PRIMARY KEY,
  "militantId" TEXT         NOT NULL,
  "autorId"    TEXT         NOT NULL,
  "autorNom"   TEXT         NOT NULL,
  "autorRol"   TEXT         NOT NULL,
  "text"       TEXT         NOT NULL,
  "sensitiva"  BOOLEAN      NOT NULL DEFAULT false,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JoventNota_militantId_fkey"
    FOREIGN KEY ("militantId") REFERENCES "MilitantJove"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "JoventHistorial" (
  "id"         TEXT PRIMARY KEY,
  "militantId" TEXT         NOT NULL,
  "accio"      TEXT         NOT NULL,
  "camp"       TEXT,
  "valorAntic" TEXT,
  "valorNou"   TEXT,
  "autorId"    TEXT,
  "autorNom"   TEXT         NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JoventHistorial_militantId_fkey"
    FOREIGN KEY ("militantId") REFERENCES "MilitantJove"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "JoventObjectiu" (
  "id"              TEXT PRIMARY KEY,
  "territori"       "TerritoriJovent" UNIQUE,
  "totalActius"     INT NOT NULL DEFAULT 0,
  "moltActius"      INT NOT NULL DEFAULT 0,
  "altesPerMes"     INT NOT NULL DEFAULT 0,
  "maxSuperenEdat"  INT NOT NULL DEFAULT 0,
  "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedByUserId" TEXT
);

CREATE TABLE IF NOT EXISTS "JoventImportLog" (
  "id"             TEXT PRIMARY KEY,
  "nomFitxer"      TEXT         NOT NULL,
  "midaBytes"      INT          NOT NULL,
  "totalRegistres" INT          NOT NULL,
  "nousRegistres"  INT          NOT NULL,
  "actualitzats"   INT          NOT NULL,
  "baixes"         INT          NOT NULL,
  "errors"         INT          NOT NULL,
  "duplicats"      INT          NOT NULL,
  "autorId"        TEXT         NOT NULL,
  "autorNom"       TEXT         NOT NULL,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Comarca" (
  "id"        TEXT PRIMARY KEY,
  "nom"       TEXT             NOT NULL,
  "territori" "TerritoriJovent" NOT NULL,
  "createdAt" TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("nom", "territori")
);

CREATE TABLE IF NOT EXISTS "ComarcaSinonim" (
  "id"        TEXT PRIMARY KEY,
  "nom"       TEXT         NOT NULL UNIQUE,
  "comarcaId" TEXT         NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ComarcaSinonim_comarcaId_fkey"
    FOREIGN KEY ("comarcaId") REFERENCES "Comarca"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "Municipi" (
  "id"        TEXT PRIMARY KEY,
  "nom"       TEXT         NOT NULL,
  "comarcaId" TEXT         NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("nom", "comarcaId"),
  CONSTRAINT "Municipi_comarcaId_fkey"
    FOREIGN KEY ("comarcaId") REFERENCES "Comarca"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "MunicipiSinonim" (
  "id"         TEXT PRIMARY KEY,
  "nom"        TEXT         NOT NULL UNIQUE,
  "municipiId" TEXT         NOT NULL,
  "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MunicipiSinonim_municipiId_fkey"
    FOREIGN KEY ("municipiId") REFERENCES "Municipi"("id") ON DELETE CASCADE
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

-- Puntuació de rellevància a les alertes de notícies
ALTER TABLE "AlertaNoticia"
  ADD COLUMN IF NOT EXISTS "relevanciaScore" INT NOT NULL DEFAULT 0;

-- Columnes de contacte de militant (afegides posteriorment)
ALTER TABLE "MilitantJove"
  ADD COLUMN IF NOT EXISTS "telefon"       TEXT,
  ADD COLUMN IF NOT EXISTS "emailContacte" TEXT;

-- =========================
-- INDEXES
-- =========================

CREATE INDEX IF NOT EXISTS "DriveNode_ownerId_parentId_idx"
  ON "DriveNode"("ownerId", "parentId");

CREATE UNIQUE INDEX IF NOT EXISTS "DriveNode_rutaFisica_key"
  ON "DriveNode"("rutaFisica")
  WHERE "rutaFisica" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "JoventResponsable_rol_idx"       ON "JoventResponsable"("rol");
CREATE INDEX IF NOT EXISTS "JoventResponsable_territori_idx"  ON "JoventResponsable"("territori");
CREATE INDEX IF NOT EXISTS "MilitantJove_territori_idx"       ON "MilitantJove"("territori");
CREATE INDEX IF NOT EXISTS "MilitantJove_comarca_idx"         ON "MilitantJove"("comarca");
CREATE INDEX IF NOT EXISTS "MilitantJove_municipi_idx"        ON "MilitantJove"("municipi");
CREATE INDEX IF NOT EXISTS "MilitantJove_estat_idx"           ON "MilitantJove"("estat");
CREATE INDEX IF NOT EXISTS "MilitantJove_activitat_idx"       ON "MilitantJove"("activitat");
CREATE INDEX IF NOT EXISTS "MilitantJove_potencial_idx"       ON "MilitantJove"("potencial");
CREATE INDEX IF NOT EXISTS "MilitantJove_dataAlta_idx"        ON "MilitantJove"("dataAlta" DESC);
CREATE INDEX IF NOT EXISTS "JoventNota_militantId_idx"        ON "JoventNota"("militantId");
CREATE INDEX IF NOT EXISTS "JoventNota_autorId_idx"           ON "JoventNota"("autorId");
CREATE INDEX IF NOT EXISTS "JoventHistorial_militantId_idx"   ON "JoventHistorial"("militantId");
CREATE INDEX IF NOT EXISTS "JoventObjectiu_territori_idx"     ON "JoventObjectiu"("territori");
CREATE INDEX IF NOT EXISTS "JoventImportLog_createdAt_idx"    ON "JoventImportLog"("createdAt" DESC);
CREATE INDEX IF NOT EXISTS "Comarca_territori_idx"            ON "Comarca"("territori");
CREATE INDEX IF NOT EXISTS "ComarcaSinonim_comarcaId_idx"     ON "ComarcaSinonim"("comarcaId");
CREATE INDEX IF NOT EXISTS "Municipi_comarcaId_idx"           ON "Municipi"("comarcaId");
CREATE INDEX IF NOT EXISTS "MunicipiSinonim_municipiId_idx"   ON "MunicipiSinonim"("municipiId");

-- =========================
-- CLEANUP: elimina files NULL duplicades a JoventObjectiu
-- (poden aparèixer per ON CONFLICT DO NOTHING que no captura NULL=NULL)
-- =========================

DELETE FROM "JoventObjectiu"
WHERE "territori" IS NULL
  AND "id" NOT IN (
    SELECT id FROM "JoventObjectiu"
    WHERE "territori" IS NULL
    ORDER BY "updatedAt" ASC
    LIMIT 1
  );

-- =========================
-- SEED: JoventObjectiu (un per territori + un global)
-- Idempotent: usa WHERE NOT EXISTS per evitar duplicats de NULL
-- (PostgreSQL UNIQUE permet múltiples NULL, ON CONFLICT no els captura)
-- =========================

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
SELECT gen_random_uuid()::text, NULL::\"TerritoriJovent\", 0, 0, 0, 0, NOW()
WHERE NOT EXISTS (SELECT 1 FROM "JoventObjectiu" WHERE "territori" IS NULL);

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES (gen_random_uuid()::text, 'BCN',       0, 0, 0, 0, NOW())
ON CONFLICT ("territori") DO NOTHING;

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES (gen_random_uuid()::text, 'CENTRAL',   0, 0, 0, 0, NOW())
ON CONFLICT ("territori") DO NOTHING;

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES (gen_random_uuid()::text, 'GIRONA',    0, 0, 0, 0, NOW())
ON CONFLICT ("territori") DO NOTHING;

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES (gen_random_uuid()::text, 'TARRAGONA', 0, 0, 0, 0, NOW())
ON CONFLICT ("territori") DO NOTHING;

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES (gen_random_uuid()::text, 'EBRE',      0, 0, 0, 0, NOW())
ON CONFLICT ("territori") DO NOTHING;

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES (gen_random_uuid()::text, 'PONENT',    0, 0, 0, 0, NOW())
ON CONFLICT ("territori") DO NOTHING;

INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES (gen_random_uuid()::text, 'PIRINEU',   0, 0, 0, 0, NOW())
ON CONFLICT ("territori") DO NOTHING;

-- =========================
-- RESET JOVENT DATA (fresh import)
-- =========================

TRUNCATE TABLE "MilitantJove", "JoventImportLog" RESTART IDENTITY CASCADE;
