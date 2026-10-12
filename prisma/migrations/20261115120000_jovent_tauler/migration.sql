-- Tauler kanban del Jovent (columnes, sprints, targetes, subtasques, comentaris,
-- historial i lectura d'avisos). Un únic tauler per a tot el mòdul. Idempotent.

DO $$ BEGIN
  CREATE TYPE "JoventSprintEstat" AS ENUM ('PLANIFICAT', 'ACTIU', 'TANCAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "JoventTascaPrioritat" AS ENUM ('BAIXA', 'MITJANA', 'ALTA', 'URGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "JoventTascaTipus" AS ENUM ('TASCA', 'INCIDENCIA', 'MILLORA', 'INVESTIGACIO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "JoventColumna" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'slate',
    "ordre" DOUBLE PRECISION NOT NULL,
    "limitWip" INTEGER,
    "finalitza" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoventColumna_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JoventSprint" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "objectiu" TEXT,
    "dataInici" TIMESTAMP(3),
    "dataFi" TIMESTAMP(3),
    "estat" "JoventSprintEstat" NOT NULL DEFAULT 'PLANIFICAT',
    "iniciatAt" TIMESTAMP(3),
    "tancatAt" TIMESTAMP(3),
    "targetesCompromeses" INTEGER,
    "puntsCompromesos" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JoventSprint_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JoventTasca" (
    "id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT,
    "tipus" "JoventTascaTipus" NOT NULL DEFAULT 'TASCA',
    "prioritat" "JoventTascaPrioritat" NOT NULL DEFAULT 'MITJANA',
    "punts" INTEGER,
    "etiquetes" TEXT[],
    "dataLimit" TIMESTAMP(3),
    "columnaId" TEXT NOT NULL,
    "sprintId" TEXT,
    "ordre" DOUBLE PRECISION NOT NULL,
    "completadaAt" TIMESTAMP(3),
    "arxivadaAt" TIMESTAMP(3),
    "creadorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JoventTasca_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JoventTascaActivitat" (
    "id" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "actorId" TEXT,
    "tipus" TEXT NOT NULL,
    "dades" JSONB,
    "usuariId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoventTascaActivitat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JoventTascaAssignat" (
    "tascaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "JoventTascaAssignat_pkey" PRIMARY KEY ("tascaId","userId")
);

CREATE TABLE IF NOT EXISTS "JoventSubtasca" (
    "id" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "feta" BOOLEAN NOT NULL DEFAULT false,
    "ordre" DOUBLE PRECISION NOT NULL,
    "assignatId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoventSubtasca_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JoventTascaComentari" (
    "id" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "autorId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JoventTascaComentari_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "JoventTaulerLectura" (
    "userId" TEXT NOT NULL,
    "avisosVistsAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JoventTaulerLectura_pkey" PRIMARY KEY ("userId")
);

CREATE INDEX IF NOT EXISTS "JoventColumna_ordre_idx" ON "JoventColumna"("ordre");

CREATE INDEX IF NOT EXISTS "JoventSprint_estat_idx" ON "JoventSprint"("estat");

CREATE UNIQUE INDEX IF NOT EXISTS "JoventTasca_numero_key" ON "JoventTasca"("numero");

CREATE INDEX IF NOT EXISTS "JoventTasca_sprintId_idx" ON "JoventTasca"("sprintId");

CREATE INDEX IF NOT EXISTS "JoventTasca_columnaId_idx" ON "JoventTasca"("columnaId");

CREATE INDEX IF NOT EXISTS "JoventTascaActivitat_tascaId_createdAt_idx" ON "JoventTascaActivitat"("tascaId", "createdAt");

CREATE INDEX IF NOT EXISTS "JoventTascaActivitat_usuariId_createdAt_idx" ON "JoventTascaActivitat"("usuariId", "createdAt");

CREATE INDEX IF NOT EXISTS "JoventTascaAssignat_userId_idx" ON "JoventTascaAssignat"("userId");

CREATE INDEX IF NOT EXISTS "JoventSubtasca_tascaId_idx" ON "JoventSubtasca"("tascaId");

CREATE INDEX IF NOT EXISTS "JoventTascaComentari_tascaId_createdAt_idx" ON "JoventTascaComentari"("tascaId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "JoventTasca" ADD CONSTRAINT "JoventTasca_columnaId_fkey" FOREIGN KEY ("columnaId") REFERENCES "JoventColumna"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTasca" ADD CONSTRAINT "JoventTasca_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "JoventSprint"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTasca" ADD CONSTRAINT "JoventTasca_creadorId_fkey" FOREIGN KEY ("creadorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTascaActivitat" ADD CONSTRAINT "JoventTascaActivitat_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "JoventTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTascaActivitat" ADD CONSTRAINT "JoventTascaActivitat_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTascaActivitat" ADD CONSTRAINT "JoventTascaActivitat_usuariId_fkey" FOREIGN KEY ("usuariId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTascaAssignat" ADD CONSTRAINT "JoventTascaAssignat_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "JoventTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTascaAssignat" ADD CONSTRAINT "JoventTascaAssignat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventSubtasca" ADD CONSTRAINT "JoventSubtasca_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "JoventTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventSubtasca" ADD CONSTRAINT "JoventSubtasca_assignatId_fkey" FOREIGN KEY ("assignatId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTascaComentari" ADD CONSTRAINT "JoventTascaComentari_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "JoventTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTascaComentari" ADD CONSTRAINT "JoventTascaComentari_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "JoventTaulerLectura" ADD CONSTRAINT "JoventTaulerLectura_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
