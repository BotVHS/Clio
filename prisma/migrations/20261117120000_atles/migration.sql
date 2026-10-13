-- Atles d'implantació territorial: camps INE/territori als models existents (Comarca,
-- Municipi, EspaiMunicipal, MilitantJove), àmbits, implantació, catàlegs editables
-- (òrgans, càrrecs, quadres mínims, estats, flux de candidatures, regles d'alerta),
-- persones, eleccions, candidatures, regidors, resultats, objectius, activitat,
-- recomptes, abast d'usuaris i paràmetres. Idempotent. Les dades (territori i
-- catàlegs) les sembren scripts/seed-territori.js i scripts/seed-atles.js.

DO $$ BEGIN
  CREATE TYPE "AtlesAmbitTipus" AS ENUM ('CATALUNYA', 'VEGUERIA', 'DEMARCACIO', 'MUNICIPI', 'DISTRICTE', 'BARRI', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesNivell" AS ENUM ('NACIONAL', 'VEGUERIA', 'COMARCA', 'LOCAL', 'DISTRICTE', 'BARRI', 'SECTORIAL', 'EXTERIOR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesPrioritat" AS ENUM ('ALTA', 'MITJANA', 'BAIXA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesOrganEstat" AS ENUM ('PROVISIONAL', 'CONSTITUIT', 'EN_RENOVACIO', 'DISSOLT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesCarrecEstat" AS ENUM ('VACANT', 'OCUPAT', 'EN_FUNCIONS', 'PROPOSAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesCategoriaCarrec" AS ENUM ('ORGANIC', 'ELECTORAL', 'INSTITUCIONAL', 'TERRITORIAL', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesEleccioTipus" AS ENUM ('MUNICIPALS', 'PARLAMENT', 'GENERALS', 'EUROPEES', 'ALTRES');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesCandidatEstat" AS ENUM ('PROPOSAT', 'CONFIRMAT', 'ACCEPTACIO_SIGNADA', 'DOCUMENTACIO_OK', 'RENUNCIA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesRegidorEstat" AS ENUM ('ACTIU', 'NO_ADSCRIT', 'BAIXA', 'EXPULSAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesSeveritat" AS ENUM ('CRITICA', 'AVIS', 'INFO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesGestioAlerta" AS ENUM ('OBERTA', 'ASSIGNADA', 'AJORNADA', 'DESCARTADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesActivitatTipus" AS ENUM ('NOTA', 'REUNIO', 'CONTACTE', 'ACTE', 'INCIDENCIA', 'TASCA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "AtlesObjectiuTipus" AS ENUM ('ESTAT_IMPLANTACIO', 'CAP_DE_LLISTA', 'LLISTA_COMPLETA', 'ORGAN_CONSTITUIT', 'AFILIATS', 'MILITANTS_JOVES', 'REGIDORS', 'PERCENTATGE_VOT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'ATLES';

ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS     "municipiIne" TEXT;

ALTER TABLE "MilitantJove" ADD COLUMN IF NOT EXISTS     "municipiIne" TEXT;

ALTER TABLE "Comarca" ADD COLUMN IF NOT EXISTS     "capital" TEXT,
ADD COLUMN IF NOT EXISTS     "codi" TEXT,
ADD COLUMN IF NOT EXISTS     "oficial" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS     "vegueriaCodi" TEXT;

ALTER TABLE "Municipi" ADD COLUMN IF NOT EXISTS     "idescat" TEXT,
ADD COLUMN IF NOT EXISTS     "ine" TEXT,
ADD COLUMN IF NOT EXISTS     "oficial" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS     "poblacio" INTEGER,
ADD COLUMN IF NOT EXISTS     "poblacioAny" INTEGER,
ADD COLUMN IF NOT EXISTS     "superficieKm2" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS     "vegueriaCodi" TEXT;

CREATE TABLE IF NOT EXISTS "AtlesAmbit" (
    "id" TEXT NOT NULL,
    "tipus" "AtlesAmbitTipus" NOT NULL,
    "codi" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "parentId" TEXT,
    "municipiIne" TEXT,
    "comarcaCodi" TEXT,
    "vegueriaCodi" TEXT,
    "poblacio" INTEGER,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "oficial" BOOLEAN NOT NULL DEFAULT true,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesAmbit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesEstatImplantacio" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "ordre" INTEGER NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#E8EDF3',
    "criteris" JSONB NOT NULL DEFAULT '[]',
    "presencia" BOOLEAN NOT NULL DEFAULT false,
    "refEstatuts" TEXT,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesEstatImplantacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesImplantacio" (
    "id" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "estatManualId" TEXT,
    "motiuManual" TEXT,
    "estatClau" TEXT,
    "prioritat" "AtlesPrioritat",
    "etiquetes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "cobertPerAmbitId" TEXT,
    "resum" TEXT,
    "responsableUserId" TEXT,
    "revisio" INTEGER NOT NULL DEFAULT 1,
    "actualitzatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesImplantacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesImplantacioHistorial" (
    "id" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "estatAbans" TEXT,
    "estatNou" TEXT NOT NULL,
    "manual" BOOLEAN NOT NULL DEFAULT false,
    "motiu" TEXT,
    "autorId" TEXT,
    "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtlesImplantacioHistorial_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesTipusOrgan" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "nivell" "AtlesNivell" NOT NULL,
    "descripcio" TEXT,
    "composicio" TEXT,
    "minMembres" INTEGER,
    "maxMembres" INTEGER,
    "membresImparell" BOOLEAN NOT NULL DEFAULT false,
    "mandatMesos" INTEGER,
    "maxMandats" INTEGER,
    "reunioCadaDies" INTEGER,
    "constitueixAgrupacio" BOOLEAN NOT NULL DEFAULT false,
    "minAfiliats" INTEGER,
    "refEstatuts" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesTipusOrgan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesTipusCarrec" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "categoria" "AtlesCategoriaCarrec" NOT NULL,
    "descripcio" TEXT,
    "nivells" "AtlesNivell"[] DEFAULT ARRAY[]::"AtlesNivell"[],
    "electe" BOOLEAN NOT NULL DEFAULT false,
    "public" BOOLEAN NOT NULL DEFAULT false,
    "multiple" BOOLEAN NOT NULL DEFAULT false,
    "refEstatuts" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesTipusCarrec_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesQuadreMinim" (
    "id" TEXT NOT NULL,
    "tipusOrganId" TEXT NOT NULL,
    "tipusCarrecId" TEXT NOT NULL,
    "obligatori" BOOLEAN NOT NULL DEFAULT false,
    "minim" INTEGER NOT NULL DEFAULT 0,
    "maxim" INTEGER,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actiu" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AtlesQuadreMinim_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesOrgan" (
    "id" TEXT NOT NULL,
    "tipusId" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "estat" "AtlesOrganEstat" NOT NULL DEFAULT 'PROVISIONAL',
    "dataConstitucio" TIMESTAMP(3),
    "dataEleccio" TIMESTAMP(3),
    "dataFiMandat" TIMESTAMP(3),
    "mandatNum" INTEGER,
    "actaDriveNodeId" TEXT,
    "organigramaId" TEXT,
    "notes" TEXT,
    "revisio" INTEGER NOT NULL DEFAULT 1,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesOrgan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesOrganAmbit" (
    "organId" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,

    CONSTRAINT "AtlesOrganAmbit_pkey" PRIMARY KEY ("organId","ambitId")
);

CREATE TABLE IF NOT EXISTS "AtlesCarrec" (
    "id" TEXT NOT NULL,
    "tipusCarrecId" TEXT NOT NULL,
    "organId" TEXT,
    "ambitId" TEXT,
    "personaId" TEXT,
    "estat" "AtlesCarrecEstat" NOT NULL DEFAULT 'OCUPAT',
    "origen" TEXT,
    "dataInici" TIMESTAMP(3),
    "dataFi" TIMESTAMP(3),
    "motiuFi" TEXT,
    "vacantDes" TIMESTAMP(3),
    "mandatNum" INTEGER,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "documentDriveNodeId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesCarrec_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesPersona" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "cognoms" TEXT,
    "sexe" TEXT,
    "telefon" TEXT,
    "email" TEXT,
    "ambitId" TEXT,
    "userId" TEXT,
    "militantJoveId" TEXT,
    "afiliat" BOOLEAN NOT NULL DEFAULT false,
    "dataAfiliacio" TIMESTAMP(3),
    "quotaAlDia" BOOLEAN,
    "visibilitat" TEXT NOT NULL DEFAULT 'PRIVADA',
    "baseLegal" TEXT,
    "consentimentAt" TIMESTAMP(3),
    "notes" TEXT,
    "baixa" TIMESTAMP(3),
    "anonimitzada" BOOLEAN NOT NULL DEFAULT false,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesPersona_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesEleccio" (
    "id" TEXT NOT NULL,
    "tipus" "AtlesEleccioTipus" NOT NULL,
    "nom" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "dataConvocatoria" TIMESTAMP(3),
    "activa" BOOLEAN NOT NULL DEFAULT false,
    "reglaParitat" JSONB,
    "calendari" JSONB,
    "diadEleccioId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesEleccio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesEstatCandidatura" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "ordre" INTEGER NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#E8EDF3',
    "transicions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "fase" TEXT NOT NULL DEFAULT 'PREPARACIO',
    "terminiDies" INTEGER,
    "refEstatuts" TEXT,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesEstatCandidatura_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesCandidatura" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "estatId" TEXT NOT NULL,
    "capDeLlistaId" TEXT,
    "capConfirmat" BOOLEAN NOT NULL DEFAULT false,
    "dataDesignacio" TIMESTAMP(3),
    "marca" TEXT,
    "primaries" BOOLEAN,
    "notes" TEXT,
    "revisio" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesCandidatura_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesCandidaturaHistorial" (
    "id" TEXT NOT NULL,
    "candidaturaId" TEXT NOT NULL,
    "estatAbans" TEXT,
    "estatNou" TEXT NOT NULL,
    "motiu" TEXT,
    "autorId" TEXT,
    "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtlesCandidaturaHistorial_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesCandidat" (
    "id" TEXT NOT NULL,
    "candidaturaId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "suplent" BOOLEAN NOT NULL DEFAULT false,
    "estat" "AtlesCandidatEstat" NOT NULL DEFAULT 'PROPOSAT',
    "acceptacioSignada" BOOLEAN NOT NULL DEFAULT false,
    "elegibilitatVerificada" BOOLEAN NOT NULL DEFAULT false,
    "excepcioMilitancia" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesCandidat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesRegidor" (
    "id" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "personaId" TEXT,
    "nom" TEXT NOT NULL,
    "tipusCarrecId" TEXT,
    "eleccioId" TEXT,
    "govern" BOOLEAN NOT NULL DEFAULT false,
    "estat" "AtlesRegidorEstat" NOT NULL DEFAULT 'ACTIU',
    "dataAlta" TIMESTAMP(3),
    "dataBaixa" TIMESTAMP(3),
    "motiuBaixa" TEXT,
    "mandatNum" INTEGER,
    "municipiRegidorId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesRegidor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesFont" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "url" TEXT,
    "dataConsulta" TIMESTAMP(3),
    "descripcio" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtlesFont_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesResultat" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "cens" INTEGER,
    "votants" INTEGER,
    "votsValids" INTEGER,
    "vots" INTEGER NOT NULL,
    "percentatge" DOUBLE PRECISION,
    "regidors" INTEGER,
    "posicio" INTEGER,
    "fontId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesResultat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesObjectiu" (
    "id" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "eleccioId" TEXT,
    "tipus" "AtlesObjectiuTipus" NOT NULL,
    "valorObjectiu" DOUBLE PRECISION NOT NULL,
    "dataLimit" TIMESTAMP(3),
    "responsableUserId" TEXT,
    "notes" TEXT,
    "assolitAt" TIMESTAMP(3),
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesObjectiu_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesActivitat" (
    "id" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "organId" TEXT,
    "tipus" "AtlesActivitatTipus" NOT NULL DEFAULT 'NOTA',
    "titol" TEXT,
    "text" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "properaAccio" TEXT,
    "venciment" TIMESTAMP(3),
    "feta" BOOLEAN NOT NULL DEFAULT false,
    "privada" BOOLEAN NOT NULL DEFAULT false,
    "autorId" TEXT,
    "autorNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesActivitat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesRecompte" (
    "id" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "valor" INTEGER NOT NULL,
    "font" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtlesRecompte_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesAmbitUsuari" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ambitId" TEXT NOT NULL,
    "edicio" BOOLEAN NOT NULL DEFAULT false,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtlesAmbitUsuari_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesReglaAlerta" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "severitat" "AtlesSeveritat" NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "notificar" BOOLEAN NOT NULL DEFAULT false,
    "parametres" JSONB NOT NULL DEFAULT '{}',
    "refEstatuts" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesReglaAlerta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesAlertaEstat" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "reglaClau" TEXT NOT NULL,
    "ambitId" TEXT,
    "estat" "AtlesGestioAlerta" NOT NULL DEFAULT 'OBERTA',
    "assignadaA" TEXT,
    "ajornadaFins" TIMESTAMP(3),
    "motiu" TEXT,
    "notificadaAt" TIMESTAMP(3),
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesAlertaEstat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AtlesParametre" (
    "clau" TEXT NOT NULL,
    "valor" JSONB NOT NULL,
    "descripcio" TEXT,
    "actualitzatPerId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtlesParametre_pkey" PRIMARY KEY ("clau")
);

CREATE INDEX IF NOT EXISTS "AtlesAmbit_parentId_idx" ON "AtlesAmbit"("parentId");

CREATE INDEX IF NOT EXISTS "AtlesAmbit_municipiIne_idx" ON "AtlesAmbit"("municipiIne");

CREATE INDEX IF NOT EXISTS "AtlesAmbit_comarcaCodi_idx" ON "AtlesAmbit"("comarcaCodi");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesAmbit_tipus_codi_key" ON "AtlesAmbit"("tipus", "codi");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesEstatImplantacio_clau_key" ON "AtlesEstatImplantacio"("clau");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesImplantacio_ambitId_key" ON "AtlesImplantacio"("ambitId");

CREATE INDEX IF NOT EXISTS "AtlesImplantacio_prioritat_idx" ON "AtlesImplantacio"("prioritat");

CREATE INDEX IF NOT EXISTS "AtlesImplantacioHistorial_ambitId_data_idx" ON "AtlesImplantacioHistorial"("ambitId", "data");

CREATE INDEX IF NOT EXISTS "AtlesImplantacioHistorial_data_idx" ON "AtlesImplantacioHistorial"("data");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesTipusOrgan_clau_key" ON "AtlesTipusOrgan"("clau");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesTipusCarrec_clau_key" ON "AtlesTipusCarrec"("clau");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesQuadreMinim_tipusOrganId_tipusCarrecId_key" ON "AtlesQuadreMinim"("tipusOrganId", "tipusCarrecId");

CREATE INDEX IF NOT EXISTS "AtlesOrgan_ambitId_idx" ON "AtlesOrgan"("ambitId");

CREATE INDEX IF NOT EXISTS "AtlesOrgan_tipusId_estat_idx" ON "AtlesOrgan"("tipusId", "estat");

CREATE INDEX IF NOT EXISTS "AtlesOrganAmbit_ambitId_idx" ON "AtlesOrganAmbit"("ambitId");

CREATE INDEX IF NOT EXISTS "AtlesCarrec_organId_dataFi_idx" ON "AtlesCarrec"("organId", "dataFi");

CREATE INDEX IF NOT EXISTS "AtlesCarrec_personaId_idx" ON "AtlesCarrec"("personaId");

CREATE INDEX IF NOT EXISTS "AtlesCarrec_ambitId_tipusCarrecId_idx" ON "AtlesCarrec"("ambitId", "tipusCarrecId");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesPersona_userId_key" ON "AtlesPersona"("userId");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesPersona_militantJoveId_key" ON "AtlesPersona"("militantJoveId");

CREATE INDEX IF NOT EXISTS "AtlesPersona_ambitId_idx" ON "AtlesPersona"("ambitId");

CREATE INDEX IF NOT EXISTS "AtlesPersona_cognoms_nom_idx" ON "AtlesPersona"("cognoms", "nom");

CREATE INDEX IF NOT EXISTS "AtlesEleccio_tipus_data_idx" ON "AtlesEleccio"("tipus", "data");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesEstatCandidatura_clau_key" ON "AtlesEstatCandidatura"("clau");

CREATE INDEX IF NOT EXISTS "AtlesCandidatura_estatId_idx" ON "AtlesCandidatura"("estatId");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesCandidatura_eleccioId_ambitId_key" ON "AtlesCandidatura"("eleccioId", "ambitId");

CREATE INDEX IF NOT EXISTS "AtlesCandidaturaHistorial_candidaturaId_data_idx" ON "AtlesCandidaturaHistorial"("candidaturaId", "data");

CREATE INDEX IF NOT EXISTS "AtlesCandidat_personaId_idx" ON "AtlesCandidat"("personaId");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesCandidat_candidaturaId_suplent_ordre_key" ON "AtlesCandidat"("candidaturaId", "suplent", "ordre");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesRegidor_municipiRegidorId_key" ON "AtlesRegidor"("municipiRegidorId");

CREATE INDEX IF NOT EXISTS "AtlesRegidor_ambitId_estat_idx" ON "AtlesRegidor"("ambitId", "estat");

CREATE INDEX IF NOT EXISTS "AtlesRegidor_personaId_idx" ON "AtlesRegidor"("personaId");

CREATE INDEX IF NOT EXISTS "AtlesResultat_ambitId_idx" ON "AtlesResultat"("ambitId");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesResultat_eleccioId_ambitId_key" ON "AtlesResultat"("eleccioId", "ambitId");

CREATE INDEX IF NOT EXISTS "AtlesObjectiu_ambitId_idx" ON "AtlesObjectiu"("ambitId");

CREATE INDEX IF NOT EXISTS "AtlesObjectiu_dataLimit_idx" ON "AtlesObjectiu"("dataLimit");

CREATE INDEX IF NOT EXISTS "AtlesActivitat_ambitId_data_idx" ON "AtlesActivitat"("ambitId", "data");

CREATE INDEX IF NOT EXISTS "AtlesActivitat_organId_data_idx" ON "AtlesActivitat"("organId", "data");

CREATE INDEX IF NOT EXISTS "AtlesActivitat_venciment_feta_idx" ON "AtlesActivitat"("venciment", "feta");

CREATE INDEX IF NOT EXISTS "AtlesRecompte_tipus_data_idx" ON "AtlesRecompte"("tipus", "data");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesRecompte_ambitId_tipus_data_key" ON "AtlesRecompte"("ambitId", "tipus", "data");

CREATE INDEX IF NOT EXISTS "AtlesAmbitUsuari_userId_idx" ON "AtlesAmbitUsuari"("userId");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesAmbitUsuari_userId_ambitId_key" ON "AtlesAmbitUsuari"("userId", "ambitId");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesReglaAlerta_clau_key" ON "AtlesReglaAlerta"("clau");

CREATE UNIQUE INDEX IF NOT EXISTS "AtlesAlertaEstat_clau_key" ON "AtlesAlertaEstat"("clau");

CREATE INDEX IF NOT EXISTS "AtlesAlertaEstat_reglaClau_idx" ON "AtlesAlertaEstat"("reglaClau");

CREATE INDEX IF NOT EXISTS "AtlesAlertaEstat_ambitId_idx" ON "AtlesAlertaEstat"("ambitId");

CREATE UNIQUE INDEX IF NOT EXISTS "EspaiMunicipal_municipiIne_key" ON "EspaiMunicipal"("municipiIne");

CREATE INDEX IF NOT EXISTS "MilitantJove_municipiIne_idx" ON "MilitantJove"("municipiIne");

CREATE UNIQUE INDEX IF NOT EXISTS "Comarca_codi_key" ON "Comarca"("codi");

CREATE UNIQUE INDEX IF NOT EXISTS "Municipi_ine_key" ON "Municipi"("ine");

CREATE UNIQUE INDEX IF NOT EXISTS "Municipi_idescat_key" ON "Municipi"("idescat");

DO $$ BEGIN
  ALTER TABLE "AtlesAmbit" ADD CONSTRAINT "AtlesAmbit_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "AtlesAmbit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesImplantacio" ADD CONSTRAINT "AtlesImplantacio_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesImplantacio" ADD CONSTRAINT "AtlesImplantacio_estatManualId_fkey" FOREIGN KEY ("estatManualId") REFERENCES "AtlesEstatImplantacio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesQuadreMinim" ADD CONSTRAINT "AtlesQuadreMinim_tipusOrganId_fkey" FOREIGN KEY ("tipusOrganId") REFERENCES "AtlesTipusOrgan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesQuadreMinim" ADD CONSTRAINT "AtlesQuadreMinim_tipusCarrecId_fkey" FOREIGN KEY ("tipusCarrecId") REFERENCES "AtlesTipusCarrec"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesOrgan" ADD CONSTRAINT "AtlesOrgan_tipusId_fkey" FOREIGN KEY ("tipusId") REFERENCES "AtlesTipusOrgan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesOrgan" ADD CONSTRAINT "AtlesOrgan_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesOrganAmbit" ADD CONSTRAINT "AtlesOrganAmbit_organId_fkey" FOREIGN KEY ("organId") REFERENCES "AtlesOrgan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesOrganAmbit" ADD CONSTRAINT "AtlesOrganAmbit_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCarrec" ADD CONSTRAINT "AtlesCarrec_tipusCarrecId_fkey" FOREIGN KEY ("tipusCarrecId") REFERENCES "AtlesTipusCarrec"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCarrec" ADD CONSTRAINT "AtlesCarrec_organId_fkey" FOREIGN KEY ("organId") REFERENCES "AtlesOrgan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCarrec" ADD CONSTRAINT "AtlesCarrec_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCarrec" ADD CONSTRAINT "AtlesCarrec_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "AtlesPersona"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesPersona" ADD CONSTRAINT "AtlesPersona_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCandidatura" ADD CONSTRAINT "AtlesCandidatura_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "AtlesEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCandidatura" ADD CONSTRAINT "AtlesCandidatura_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCandidatura" ADD CONSTRAINT "AtlesCandidatura_estatId_fkey" FOREIGN KEY ("estatId") REFERENCES "AtlesEstatCandidatura"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCandidatura" ADD CONSTRAINT "AtlesCandidatura_capDeLlistaId_fkey" FOREIGN KEY ("capDeLlistaId") REFERENCES "AtlesPersona"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCandidaturaHistorial" ADD CONSTRAINT "AtlesCandidaturaHistorial_candidaturaId_fkey" FOREIGN KEY ("candidaturaId") REFERENCES "AtlesCandidatura"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCandidat" ADD CONSTRAINT "AtlesCandidat_candidaturaId_fkey" FOREIGN KEY ("candidaturaId") REFERENCES "AtlesCandidatura"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesCandidat" ADD CONSTRAINT "AtlesCandidat_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "AtlesPersona"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesRegidor" ADD CONSTRAINT "AtlesRegidor_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesRegidor" ADD CONSTRAINT "AtlesRegidor_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "AtlesPersona"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesRegidor" ADD CONSTRAINT "AtlesRegidor_tipusCarrecId_fkey" FOREIGN KEY ("tipusCarrecId") REFERENCES "AtlesTipusCarrec"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesRegidor" ADD CONSTRAINT "AtlesRegidor_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "AtlesEleccio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesResultat" ADD CONSTRAINT "AtlesResultat_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "AtlesEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesResultat" ADD CONSTRAINT "AtlesResultat_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesResultat" ADD CONSTRAINT "AtlesResultat_fontId_fkey" FOREIGN KEY ("fontId") REFERENCES "AtlesFont"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesObjectiu" ADD CONSTRAINT "AtlesObjectiu_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesObjectiu" ADD CONSTRAINT "AtlesObjectiu_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "AtlesEleccio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesActivitat" ADD CONSTRAINT "AtlesActivitat_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesActivitat" ADD CONSTRAINT "AtlesActivitat_organId_fkey" FOREIGN KEY ("organId") REFERENCES "AtlesOrgan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesRecompte" ADD CONSTRAINT "AtlesRecompte_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "AtlesAmbitUsuari" ADD CONSTRAINT "AtlesAmbitUsuari_ambitId_fkey" FOREIGN KEY ("ambitId") REFERENCES "AtlesAmbit"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
