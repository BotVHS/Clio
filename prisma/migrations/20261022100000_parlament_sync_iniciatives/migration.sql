-- Mòdul Parlament: sincronització amb parlament.cat (historial i bloqueig per
-- espai+font), radar d'iniciatives i tràmits. Idempotent (es pot tornar a executar).

ALTER TABLE "EspaiParlamentari" ADD COLUMN IF NOT EXISTS "syncConfig" JSONB;

CREATE TABLE IF NOT EXISTS "ParlamentSincronitzacio" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "font" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'EN_CURS',
    "inici" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fi" TIMESTAMP(3),
    "resultat" JSONB,
    "error" TEXT,
    "disparadaPer" TEXT,

    CONSTRAINT "ParlamentSincronitzacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentIniciativa" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "numTram" TEXT NOT NULL,
    "tipologia" TEXT NOT NULL,
    "tipologiaNom" TEXT,
    "titol" TEXT NOT NULL,
    "titolDefinitiu" TEXT,
    "numDefinitiu" TEXT,
    "dataObertura" TIMESTAMP(3),
    "proponents" TEXT,
    "proponentsGrups" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "proponentsDiputats" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "organ" TEXT,
    "organNom" TEXT,
    "situacio" TEXT,
    "situacioCodi" TEXT,
    "cloenda" TEXT,
    "cloendaCodi" TEXT,
    "dataCloenda" TIMESTAMP(3),
    "procediment" TEXT,
    "estat" TEXT NOT NULL DEFAULT 'SENSE_DETALL',
    "descriptors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "numEntrada" TEXT,
    "publicacions" JSONB,
    "url" TEXT,
    "propia" BOOLEAN NOT NULL DEFAULT false,
    "seguida" BOOLEAN NOT NULL DEFAULT false,
    "seguidaPerId" TEXT,
    "seguidaAt" TIMESTAMP(3),
    "notes" TEXT,
    "detallAt" TIMESTAMP(3),
    "tramitsAt" TIMESTAMP(3),
    "tramitsHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentIniciativa_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ParlamentTramit" (
    "id" TEXT NOT NULL,
    "iniciativaId" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "data" TIMESTAMP(3),
    "descripcio" TEXT NOT NULL,
    "observacions" TEXT,
    "terminiInici" TIMESTAMP(3),
    "terminiFi" TIMESTAMP(3),
    "terminiDies" INTEGER,
    "organ" TEXT,
    "numSessio" TEXT,
    "numReunio" TEXT,
    "publicacio" TEXT,
    "documentUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentTramit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ParlamentSincronitzacio_espaiId_font_inici_idx" ON "ParlamentSincronitzacio"("espaiId", "font", "inici");

CREATE INDEX IF NOT EXISTS "ParlamentSincronitzacio_estat_idx" ON "ParlamentSincronitzacio"("estat");

CREATE INDEX IF NOT EXISTS "ParlamentIniciativa_espaiId_legislatura_dataObertura_idx" ON "ParlamentIniciativa"("espaiId", "legislatura", "dataObertura");

CREATE INDEX IF NOT EXISTS "ParlamentIniciativa_espaiId_tipologia_idx" ON "ParlamentIniciativa"("espaiId", "tipologia");

CREATE INDEX IF NOT EXISTS "ParlamentIniciativa_espaiId_propia_idx" ON "ParlamentIniciativa"("espaiId", "propia");

CREATE INDEX IF NOT EXISTS "ParlamentIniciativa_espaiId_seguida_idx" ON "ParlamentIniciativa"("espaiId", "seguida");

CREATE INDEX IF NOT EXISTS "ParlamentIniciativa_espaiId_estat_idx" ON "ParlamentIniciativa"("espaiId", "estat");

CREATE INDEX IF NOT EXISTS "ParlamentIniciativa_numTram_idx" ON "ParlamentIniciativa"("numTram");

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentIniciativa_espaiId_legislatura_numTram_key" ON "ParlamentIniciativa"("espaiId", "legislatura", "numTram");

CREATE INDEX IF NOT EXISTS "ParlamentTramit_iniciativaId_ordre_idx" ON "ParlamentTramit"("iniciativaId", "ordre");

CREATE INDEX IF NOT EXISTS "ParlamentTramit_terminiFi_idx" ON "ParlamentTramit"("terminiFi");

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentTramit_iniciativaId_clau_key" ON "ParlamentTramit"("iniciativaId", "clau");

DO $$ BEGIN
  ALTER TABLE "ParlamentSincronitzacio" ADD CONSTRAINT "ParlamentSincronitzacio_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentIniciativa" ADD CONSTRAINT "ParlamentIniciativa_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTramit" ADD CONSTRAINT "ParlamentTramit_iniciativaId_fkey" FOREIGN KEY ("iniciativaId") REFERENCES "ParlamentIniciativa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Bloqueig: com a màxim una execució EN_CURS per espai i font (índex únic parcial,
-- no representable a schema.prisma). El runner tracta la violació com «ja en curs».
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentSincronitzacio_espai_font_en_curs_key"
  ON "ParlamentSincronitzacio"("espaiId", "font") WHERE "estat" = 'EN_CURS';

