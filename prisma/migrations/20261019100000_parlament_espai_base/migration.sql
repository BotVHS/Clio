-- Mòdul Parlament (base): espais del grup parlamentari, rols, membres i tauler
-- kanban. Independent dels espais municipals. Idempotent (es pot tornar a executar).

DO $$ BEGIN
  CREATE TYPE "ParlamentCarrec" AS ENUM ('DIPUTAT', 'PORTAVEU', 'ASSESSOR', 'PREMSA', 'COORDINACIO', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ParlamentSprintEstat" AS ENUM ('PLANIFICAT', 'ACTIU', 'TANCAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ParlamentTascaPrioritat" AS ENUM ('BAIXA', 'MITJANA', 'ALTA', 'URGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ParlamentTascaTipus" AS ENUM ('TASCA', 'INCIDENCIA', 'MILLORA', 'INVESTIGACIO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "EspaiParlamentari" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "legislatura" TEXT,
    "descripcio" TEXT,
    "grupPropi" TEXT,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "iaProveidor" TEXT NOT NULL DEFAULT 'AUTO',
    "iaProveidorPreparacio" TEXT NOT NULL DEFAULT 'AUTO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EspaiParlamentari_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentRol" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "permisos" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentRol_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentMembre" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rolId" TEXT NOT NULL,
    "carrec" "ParlamentCarrec" NOT NULL DEFAULT 'ALTRE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "avisosVistsAt" TIMESTAMP(3),

    CONSTRAINT "ParlamentMembre_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentColumna" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'slate',
    "ordre" DOUBLE PRECISION NOT NULL,
    "limitWip" INTEGER,
    "finalitza" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParlamentColumna_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentSprint" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "objectiu" TEXT,
    "dataInici" TIMESTAMP(3),
    "dataFi" TIMESTAMP(3),
    "estat" "ParlamentSprintEstat" NOT NULL DEFAULT 'PLANIFICAT',
    "iniciatAt" TIMESTAMP(3),
    "tancatAt" TIMESTAMP(3),
    "targetesCompromeses" INTEGER,
    "puntsCompromesos" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentSprint_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentTasca" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT,
    "tipus" "ParlamentTascaTipus" NOT NULL DEFAULT 'TASCA',
    "prioritat" "ParlamentTascaPrioritat" NOT NULL DEFAULT 'MITJANA',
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

    CONSTRAINT "ParlamentTasca_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentTascaActivitat" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "actorId" TEXT,
    "tipus" TEXT NOT NULL,
    "dades" JSONB,
    "usuariId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParlamentTascaActivitat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentTascaAssignat" (
    "tascaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "ParlamentTascaAssignat_pkey" PRIMARY KEY ("tascaId","userId")
);

CREATE TABLE IF NOT EXISTS "ParlamentSubtasca" (
    "id" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "feta" BOOLEAN NOT NULL DEFAULT false,
    "ordre" DOUBLE PRECISION NOT NULL,
    "assignatId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParlamentSubtasca_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentTascaComentari" (
    "id" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "autorId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParlamentTascaComentari_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EspaiParlamentari_slug_key" ON "EspaiParlamentari"("slug");

CREATE INDEX IF NOT EXISTS "ParlamentRol_espaiId_idx" ON "ParlamentRol"("espaiId");

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentRol_espaiId_nom_key" ON "ParlamentRol"("espaiId", "nom");

CREATE INDEX IF NOT EXISTS "ParlamentMembre_userId_idx" ON "ParlamentMembre"("userId");

CREATE INDEX IF NOT EXISTS "ParlamentMembre_rolId_idx" ON "ParlamentMembre"("rolId");

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentMembre_espaiId_userId_key" ON "ParlamentMembre"("espaiId", "userId");

CREATE INDEX IF NOT EXISTS "ParlamentColumna_espaiId_ordre_idx" ON "ParlamentColumna"("espaiId", "ordre");

CREATE INDEX IF NOT EXISTS "ParlamentSprint_espaiId_estat_idx" ON "ParlamentSprint"("espaiId", "estat");

CREATE INDEX IF NOT EXISTS "ParlamentTasca_espaiId_sprintId_idx" ON "ParlamentTasca"("espaiId", "sprintId");

CREATE INDEX IF NOT EXISTS "ParlamentTasca_columnaId_idx" ON "ParlamentTasca"("columnaId");

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentTasca_espaiId_numero_key" ON "ParlamentTasca"("espaiId", "numero");

CREATE INDEX IF NOT EXISTS "ParlamentTascaActivitat_tascaId_createdAt_idx" ON "ParlamentTascaActivitat"("tascaId", "createdAt");

CREATE INDEX IF NOT EXISTS "ParlamentTascaActivitat_espaiId_usuariId_createdAt_idx" ON "ParlamentTascaActivitat"("espaiId", "usuariId", "createdAt");

CREATE INDEX IF NOT EXISTS "ParlamentTascaAssignat_userId_idx" ON "ParlamentTascaAssignat"("userId");

CREATE INDEX IF NOT EXISTS "ParlamentSubtasca_tascaId_idx" ON "ParlamentSubtasca"("tascaId");

CREATE INDEX IF NOT EXISTS "ParlamentTascaComentari_tascaId_createdAt_idx" ON "ParlamentTascaComentari"("tascaId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "ParlamentRol" ADD CONSTRAINT "ParlamentRol_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentMembre" ADD CONSTRAINT "ParlamentMembre_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentMembre" ADD CONSTRAINT "ParlamentMembre_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentMembre" ADD CONSTRAINT "ParlamentMembre_rolId_fkey" FOREIGN KEY ("rolId") REFERENCES "ParlamentRol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentColumna" ADD CONSTRAINT "ParlamentColumna_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentSprint" ADD CONSTRAINT "ParlamentSprint_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTasca" ADD CONSTRAINT "ParlamentTasca_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTasca" ADD CONSTRAINT "ParlamentTasca_columnaId_fkey" FOREIGN KEY ("columnaId") REFERENCES "ParlamentColumna"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTasca" ADD CONSTRAINT "ParlamentTasca_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "ParlamentSprint"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTasca" ADD CONSTRAINT "ParlamentTasca_creadorId_fkey" FOREIGN KEY ("creadorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaActivitat" ADD CONSTRAINT "ParlamentTascaActivitat_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaActivitat" ADD CONSTRAINT "ParlamentTascaActivitat_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "ParlamentTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaActivitat" ADD CONSTRAINT "ParlamentTascaActivitat_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaActivitat" ADD CONSTRAINT "ParlamentTascaActivitat_usuariId_fkey" FOREIGN KEY ("usuariId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaAssignat" ADD CONSTRAINT "ParlamentTascaAssignat_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "ParlamentTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaAssignat" ADD CONSTRAINT "ParlamentTascaAssignat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentSubtasca" ADD CONSTRAINT "ParlamentSubtasca_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "ParlamentTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentSubtasca" ADD CONSTRAINT "ParlamentSubtasca_assignatId_fkey" FOREIGN KEY ("assignatId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaComentari" ADD CONSTRAINT "ParlamentTascaComentari_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "ParlamentTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTascaComentari" ADD CONSTRAINT "ParlamentTascaComentari_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
