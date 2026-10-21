-- Investigació: mapa de vinculacions societàries (datoscif.es). Entitats i vincles
-- globals, identitats fusionades, investigacions, rastreigs, actes del BORME, memòria
-- cau, marques i llistes de referència (lib/investigacio/*). Additiva i idempotent.

DO $$ BEGIN
  CREATE TYPE "InvTipusEntitat" AS ENUM ('EMPRESA', 'PERSONA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "InvEstatRastreig" AS ENUM ('PENDENT', 'EN_CURS', 'ATURANT', 'ATURAT', 'COMPLETAT', 'ERROR', 'BLOQUEJAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "InvEstatSuggeriment" AS ENUM ('PENDENT', 'AUTO', 'ACCEPTAT', 'REBUTJAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "InvEntitat" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "tipus" "InvTipusEntitat" NOT NULL,
    "nom" TEXT NOT NULL,
    "nomNormalitzat" TEXT NOT NULL,
    "clauNom" TEXT NOT NULL,
    "uri" TEXT,
    "nomNou" TEXT,
    "robinson" BOOLEAN NOT NULL DEFAULT false,
    "ultimaVigencia" TEXT,
    "cif" TEXT,
    "adreca" TEXT,
    "codiPostal" TEXT,
    "municipi" TEXT,
    "provincia" TEXT,
    "capitalSocial" TEXT,
    "telefon" TEXT,
    "objecteSocial" TEXT,
    "formaJuridica" TEXT,
    "dataConstitucio" TEXT,
    "estatEmpresa" TEXT,
    "dades" JSONB,
    "fitxaAt" TIMESTAMP(3),
    "vinclesAt" TIMESTAMP(3),
    "carrecsAt" TIMESTAMP(3),
    "identitatId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvEntitat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvEnllac" (
    "id" TEXT NOT NULL,
    "origenId" TEXT NOT NULL,
    "destiId" TEXT NOT NULL,
    "carrec" TEXT NOT NULL,
    "organAdmin" TEXT,
    "desde" TEXT,
    "fins" TEXT,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "mandats" JSONB,
    "font" TEXT NOT NULL DEFAULT 'VINCULACIONS',
    "vistAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvEnllac_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvIdentitat" (
    "id" TEXT NOT NULL,
    "nomCanonic" TEXT NOT NULL,
    "tipus" "InvTipusEntitat" NOT NULL,
    "metode" TEXT NOT NULL,
    "confianca" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvIdentitat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvSuggerimentFusio" (
    "id" TEXT NOT NULL,
    "entitatAId" TEXT NOT NULL,
    "entitatBId" TEXT NOT NULL,
    "puntuacio" DOUBLE PRECISION NOT NULL,
    "motius" JSONB NOT NULL,
    "estat" "InvEstatSuggeriment" NOT NULL DEFAULT 'PENDENT',
    "deciditPerId" TEXT,
    "deciditAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvSuggerimentFusio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvInvestigacio" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "origenId" TEXT,
    "parametres" JSONB NOT NULL,
    "vista" JSONB,
    "arxivada" BOOLEAN NOT NULL DEFAULT false,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvInvestigacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvInvestigacioEntitat" (
    "investigacioId" TEXT NOT NULL,
    "entitatId" TEXT NOT NULL,
    "nivell" INTEGER NOT NULL,
    "restant" INTEGER,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "intents" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "ocult" BOOLEAN NOT NULL DEFAULT false,
    "afegidaPer" TEXT NOT NULL DEFAULT 'RASTREIG',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvInvestigacioEntitat_pkey" PRIMARY KEY ("investigacioId","entitatId")
);

CREATE TABLE IF NOT EXISTS "InvRastreig" (
    "id" TEXT NOT NULL,
    "investigacioId" TEXT NOT NULL,
    "estat" "InvEstatRastreig" NOT NULL DEFAULT 'PENDENT',
    "parametres" JSONB NOT NULL,
    "nodesVisitats" INTEGER NOT NULL DEFAULT 0,
    "peticions" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "ultimError" TEXT,
    "motiuFi" TEXT,
    "iniciatPerId" TEXT,
    "iniciatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acabatAt" TIMESTAMP(3),
    "heartbeatAt" TIMESTAMP(3),

    CONSTRAINT "InvRastreig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvActe" (
    "id" TEXT NOT NULL,
    "entitatId" TEXT NOT NULL,
    "data" TEXT,
    "dataIso" TEXT,
    "tipus" TEXT NOT NULL,
    "detall" JSONB NOT NULL,
    "dadesRegistrals" TEXT,
    "cve" TEXT,
    "pdfUrl" TEXT,
    "registre" TEXT,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvActe_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvCacheFetch" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "status" INTEGER NOT NULL,
    "cos" TEXT NOT NULL,
    "obtingutAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "caducaAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvCacheFetch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvMarca" (
    "id" TEXT NOT NULL,
    "entitatId" TEXT NOT NULL,
    "investigacioId" TEXT,
    "tipus" TEXT NOT NULL,
    "nota" TEXT,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvMarca_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvLlistaReferencia" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "font" TEXT,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvLlistaReferencia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InvLlistaElement" (
    "id" TEXT NOT NULL,
    "llistaId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "clauNom" TEXT NOT NULL,
    "cif" TEXT,
    "detall" TEXT,
    "organisme" TEXT,
    "importEur" DOUBLE PRECISION,
    "desde" TEXT,
    "fins" TEXT,

    CONSTRAINT "InvLlistaElement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "InvEntitat_slug_key" ON "InvEntitat"("slug");

CREATE INDEX IF NOT EXISTS "InvEntitat_clauNom_idx" ON "InvEntitat"("clauNom");

CREATE INDEX IF NOT EXISTS "InvEntitat_nomNormalitzat_idx" ON "InvEntitat"("nomNormalitzat");

CREATE INDEX IF NOT EXISTS "InvEntitat_cif_idx" ON "InvEntitat"("cif");

CREATE INDEX IF NOT EXISTS "InvEntitat_identitatId_idx" ON "InvEntitat"("identitatId");

CREATE INDEX IF NOT EXISTS "InvEnllac_destiId_idx" ON "InvEnllac"("destiId");

CREATE UNIQUE INDEX IF NOT EXISTS "InvEnllac_origenId_destiId_carrec_key" ON "InvEnllac"("origenId", "destiId", "carrec");

CREATE INDEX IF NOT EXISTS "InvSuggerimentFusio_estat_idx" ON "InvSuggerimentFusio"("estat");

CREATE UNIQUE INDEX IF NOT EXISTS "InvSuggerimentFusio_entitatAId_entitatBId_key" ON "InvSuggerimentFusio"("entitatAId", "entitatBId");

CREATE INDEX IF NOT EXISTS "InvInvestigacioEntitat_investigacioId_estat_nivell_idx" ON "InvInvestigacioEntitat"("investigacioId", "estat", "nivell");

CREATE INDEX IF NOT EXISTS "InvRastreig_investigacioId_iniciatAt_idx" ON "InvRastreig"("investigacioId", "iniciatAt");

CREATE INDEX IF NOT EXISTS "InvRastreig_estat_idx" ON "InvRastreig"("estat");

CREATE INDEX IF NOT EXISTS "InvActe_entitatId_dataIso_idx" ON "InvActe"("entitatId", "dataIso");

CREATE INDEX IF NOT EXISTS "InvActe_tipus_idx" ON "InvActe"("tipus");

CREATE UNIQUE INDEX IF NOT EXISTS "InvActe_entitatId_hash_key" ON "InvActe"("entitatId", "hash");

CREATE UNIQUE INDEX IF NOT EXISTS "InvCacheFetch_clau_key" ON "InvCacheFetch"("clau");

CREATE INDEX IF NOT EXISTS "InvCacheFetch_caducaAt_idx" ON "InvCacheFetch"("caducaAt");

CREATE INDEX IF NOT EXISTS "InvMarca_entitatId_idx" ON "InvMarca"("entitatId");

CREATE INDEX IF NOT EXISTS "InvMarca_investigacioId_idx" ON "InvMarca"("investigacioId");

CREATE INDEX IF NOT EXISTS "InvLlistaElement_llistaId_idx" ON "InvLlistaElement"("llistaId");

CREATE INDEX IF NOT EXISTS "InvLlistaElement_clauNom_idx" ON "InvLlistaElement"("clauNom");

CREATE INDEX IF NOT EXISTS "InvLlistaElement_cif_idx" ON "InvLlistaElement"("cif");

DO $$ BEGIN
  ALTER TABLE "InvEntitat" ADD CONSTRAINT "InvEntitat_identitatId_fkey" FOREIGN KEY ("identitatId") REFERENCES "InvIdentitat"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvEnllac" ADD CONSTRAINT "InvEnllac_origenId_fkey" FOREIGN KEY ("origenId") REFERENCES "InvEntitat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvEnllac" ADD CONSTRAINT "InvEnllac_destiId_fkey" FOREIGN KEY ("destiId") REFERENCES "InvEntitat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvInvestigacioEntitat" ADD CONSTRAINT "InvInvestigacioEntitat_investigacioId_fkey" FOREIGN KEY ("investigacioId") REFERENCES "InvInvestigacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvInvestigacioEntitat" ADD CONSTRAINT "InvInvestigacioEntitat_entitatId_fkey" FOREIGN KEY ("entitatId") REFERENCES "InvEntitat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvRastreig" ADD CONSTRAINT "InvRastreig_investigacioId_fkey" FOREIGN KEY ("investigacioId") REFERENCES "InvInvestigacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvActe" ADD CONSTRAINT "InvActe_entitatId_fkey" FOREIGN KEY ("entitatId") REFERENCES "InvEntitat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvMarca" ADD CONSTRAINT "InvMarca_entitatId_fkey" FOREIGN KEY ("entitatId") REFERENCES "InvEntitat"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvMarca" ADD CONSTRAINT "InvMarca_investigacioId_fkey" FOREIGN KEY ("investigacioId") REFERENCES "InvInvestigacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "InvLlistaElement" ADD CONSTRAINT "InvLlistaElement_llistaId_fkey" FOREIGN KEY ("llistaId") REFERENCES "InvLlistaReferencia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

