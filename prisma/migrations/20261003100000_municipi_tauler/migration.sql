-- Tauler kanban dels espais municipals: columnes, sprints, targetes,
-- persones assignades, subtasques i comentaris.

DO $$ BEGIN
  CREATE TYPE "MunicipiSprintEstat" AS ENUM ('PLANIFICAT', 'ACTIU', 'TANCAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "MunicipiTascaPrioritat" AS ENUM ('BAIXA', 'MITJANA', 'ALTA', 'URGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "MunicipiTascaTipus" AS ENUM ('TASCA', 'INCIDENCIA', 'MILLORA', 'INVESTIGACIO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "MunicipiColumna" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'slate',
    "ordre" DOUBLE PRECISION NOT NULL,
    "limitWip" INTEGER,
    "finalitza" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiColumna_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiColumna_espaiId_ordre_idx" ON "MunicipiColumna"("espaiId", "ordre");

CREATE TABLE IF NOT EXISTS "MunicipiSprint" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "objectiu" TEXT,
    "dataInici" TIMESTAMP(3),
    "dataFi" TIMESTAMP(3),
    "estat" "MunicipiSprintEstat" NOT NULL DEFAULT 'PLANIFICAT',
    "iniciatAt" TIMESTAMP(3),
    "tancatAt" TIMESTAMP(3),
    "targetesCompromeses" INTEGER,
    "puntsCompromesos" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiSprint_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiSprint_espaiId_estat_idx" ON "MunicipiSprint"("espaiId", "estat");

CREATE TABLE IF NOT EXISTS "MunicipiTasca" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT,
    "tipus" "MunicipiTascaTipus" NOT NULL DEFAULT 'TASCA',
    "prioritat" "MunicipiTascaPrioritat" NOT NULL DEFAULT 'MITJANA',
    "punts" INTEGER,
    "etiquetes" TEXT[],
    "dataLimit" TIMESTAMP(3),
    "columnaId" TEXT NOT NULL,
    "sprintId" TEXT,
    "ordre" DOUBLE PRECISION NOT NULL,
    "completadaAt" TIMESTAMP(3),
    "creadorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiTasca_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiTasca_espaiId_numero_key" ON "MunicipiTasca"("espaiId", "numero");
CREATE INDEX IF NOT EXISTS "MunicipiTasca_espaiId_sprintId_idx" ON "MunicipiTasca"("espaiId", "sprintId");
CREATE INDEX IF NOT EXISTS "MunicipiTasca_columnaId_idx" ON "MunicipiTasca"("columnaId");

CREATE TABLE IF NOT EXISTS "MunicipiTascaAssignat" (
    "tascaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    CONSTRAINT "MunicipiTascaAssignat_pkey" PRIMARY KEY ("tascaId", "userId")
);
CREATE INDEX IF NOT EXISTS "MunicipiTascaAssignat_userId_idx" ON "MunicipiTascaAssignat"("userId");

CREATE TABLE IF NOT EXISTS "MunicipiSubtasca" (
    "id" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "feta" BOOLEAN NOT NULL DEFAULT false,
    "ordre" DOUBLE PRECISION NOT NULL,
    "assignatId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiSubtasca_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiSubtasca_tascaId_idx" ON "MunicipiSubtasca"("tascaId");

CREATE TABLE IF NOT EXISTS "MunicipiTascaComentari" (
    "id" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "autorId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiTascaComentari_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiTascaComentari_tascaId_createdAt_idx" ON "MunicipiTascaComentari"("tascaId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "MunicipiColumna" ADD CONSTRAINT "MunicipiColumna_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiSprint" ADD CONSTRAINT "MunicipiSprint_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTasca" ADD CONSTRAINT "MunicipiTasca_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTasca" ADD CONSTRAINT "MunicipiTasca_columnaId_fkey" FOREIGN KEY ("columnaId") REFERENCES "MunicipiColumna"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTasca" ADD CONSTRAINT "MunicipiTasca_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "MunicipiSprint"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTasca" ADD CONSTRAINT "MunicipiTasca_creadorId_fkey" FOREIGN KEY ("creadorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaAssignat" ADD CONSTRAINT "MunicipiTascaAssignat_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "MunicipiTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaAssignat" ADD CONSTRAINT "MunicipiTascaAssignat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiSubtasca" ADD CONSTRAINT "MunicipiSubtasca_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "MunicipiTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiSubtasca" ADD CONSTRAINT "MunicipiSubtasca_assignatId_fkey" FOREIGN KEY ("assignatId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaComentari" ADD CONSTRAINT "MunicipiTascaComentari_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "MunicipiTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaComentari" ADD CONSTRAINT "MunicipiTascaComentari_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Permisos del tauler als rols per defecte ja existents (els rols
-- personalitzats es queden sense accés fins que se'ls doni expressament).
UPDATE "MunicipiRol" SET "permisos" = "permisos" || '{"tauler":"EDIT","tauler.sprints":"NONE"}'::jsonb
  WHERE "sistema" = false AND "nom" = 'Assessor' AND NOT ("permisos" ? 'tauler');
UPDATE "MunicipiRol" SET "permisos" = "permisos" || '{"tauler":"VIEW","tauler.sprints":"NONE"}'::jsonb
  WHERE "sistema" = false AND "nom" = 'Consulta' AND NOT ("permisos" ? 'tauler');
