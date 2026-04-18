-- ─── Mòdul Jovent ────────────────────────────────────────────────────────────

CREATE TYPE "MilitantEstat" AS ENUM ('ACTIU', 'BAIXA', 'SUSPES');
CREATE TYPE "NivellActivitat" AS ENUM ('MOLT_ACTIU', 'ACTIU', 'POC_ACTIU', 'INACTIU');
CREATE TYPE "PotencialPolitic" AS ENUM ('ALT', 'MIG', 'BAIX', 'NO_VALORAT');
CREATE TYPE "RolJovent" AS ENUM ('ASSESSOR_GENERAL', 'CAP_TERRITORIAL');
CREATE TYPE "TerritoriJovent" AS ENUM ('BCN', 'CENTRAL', 'GIRONA', 'TARRAGONA', 'EBRE', 'PONENT', 'PIRINEU');

-- Responsables de Jovent (usuaris amb accés al mòdul)
CREATE TABLE "JoventResponsable" (
    "id"        TEXT NOT NULL,
    "userId"    TEXT NOT NULL,
    "rol"       "RolJovent" NOT NULL,
    "territori" "TerritoriJovent",
    "actiu"     BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JoventResponsable_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "JoventResponsable_userId_key" ON "JoventResponsable"("userId");
CREATE INDEX "JoventResponsable_rol_idx" ON "JoventResponsable"("rol");
CREATE INDEX "JoventResponsable_territori_idx" ON "JoventResponsable"("territori");

ALTER TABLE "JoventResponsable" ADD CONSTRAINT "JoventResponsable_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Militants joves
CREATE TABLE "MilitantJove" (
    "id"        TEXT NOT NULL,
    "nom"       TEXT NOT NULL,
    "dataNaix"  TIMESTAMP(3) NOT NULL,
    "municipi"  TEXT NOT NULL,
    "comarca"   TEXT NOT NULL,
    "territori" "TerritoriJovent" NOT NULL,
    "dataAlta"  TIMESTAMP(3) NOT NULL,
    "estat"     "MilitantEstat" NOT NULL DEFAULT 'ACTIU',
    "activitat" "NivellActivitat" NOT NULL DEFAULT 'ACTIU',
    "potencial" "PotencialPolitic" NOT NULL DEFAULT 'NO_VALORAT',
    "etiquetes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "creatPer"  TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MilitantJove_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MilitantJove_territori_idx" ON "MilitantJove"("territori");
CREATE INDEX "MilitantJove_comarca_idx" ON "MilitantJove"("comarca");
CREATE INDEX "MilitantJove_municipi_idx" ON "MilitantJove"("municipi");
CREATE INDEX "MilitantJove_estat_idx" ON "MilitantJove"("estat");
CREATE INDEX "MilitantJove_activitat_idx" ON "MilitantJove"("activitat");
CREATE INDEX "MilitantJove_potencial_idx" ON "MilitantJove"("potencial");
CREATE INDEX "MilitantJove_dataAlta_idx" ON "MilitantJove"("dataAlta" DESC);

-- Notes internes sobre militants
CREATE TABLE "JoventNota" (
    "id"         TEXT NOT NULL,
    "militantId" TEXT NOT NULL,
    "autorId"    TEXT NOT NULL,
    "autorNom"   TEXT NOT NULL,
    "autorRol"   TEXT NOT NULL,
    "text"       TEXT NOT NULL,
    "sensitiva"  BOOLEAN NOT NULL DEFAULT false,
    "createdAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoventNota_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "JoventNota_militantId_idx" ON "JoventNota"("militantId");
CREATE INDEX "JoventNota_autorId_idx" ON "JoventNota"("autorId");
CREATE INDEX "JoventNota_createdAt_idx" ON "JoventNota"("createdAt" DESC);

ALTER TABLE "JoventNota" ADD CONSTRAINT "JoventNota_militantId_fkey"
    FOREIGN KEY ("militantId") REFERENCES "MilitantJove"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Historial de canvis
CREATE TABLE "JoventHistorial" (
    "id"          TEXT NOT NULL,
    "militantId"  TEXT NOT NULL,
    "accio"       TEXT NOT NULL,
    "camp"        TEXT,
    "valorAntic"  TEXT,
    "valorNou"    TEXT,
    "autorId"     TEXT,
    "autorNom"    TEXT NOT NULL,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoventHistorial_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "JoventHistorial_militantId_idx" ON "JoventHistorial"("militantId");
CREATE INDEX "JoventHistorial_createdAt_idx" ON "JoventHistorial"("createdAt" DESC);

ALTER TABLE "JoventHistorial" ADD CONSTRAINT "JoventHistorial_militantId_fkey"
    FOREIGN KEY ("militantId") REFERENCES "MilitantJove"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Log d'importacions Excel
CREATE TABLE "JoventImportLog" (
    "id"             TEXT NOT NULL,
    "nomFitxer"      TEXT NOT NULL,
    "midaBytes"      INTEGER NOT NULL,
    "totalRegistres" INTEGER NOT NULL,
    "nousRegistres"  INTEGER NOT NULL,
    "actualitzats"   INTEGER NOT NULL,
    "baixes"         INTEGER NOT NULL,
    "errors"         INTEGER NOT NULL,
    "duplicats"      INTEGER NOT NULL,
    "autorId"        TEXT NOT NULL,
    "autorNom"       TEXT NOT NULL,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoventImportLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "JoventImportLog_createdAt_idx" ON "JoventImportLog"("createdAt" DESC);
