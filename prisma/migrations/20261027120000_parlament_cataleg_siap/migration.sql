-- Mòdul Parlament: catàlegs de l'API JSON del SIAP (/api/siap/v1: parlamentaris,
-- entitats, càrrecs, tipus d'expedient), historial de pertinences (composicions +
-- cercador d'adscripcions amb motius i personal), diccionari de codis opacs i
-- vídeos del Canal Parlament per iniciativa. Idempotent (es pot tornar a executar).

CREATE TABLE IF NOT EXISTS "ParlamentParlamentari" (
    "codi" TEXT NOT NULL,
    "nom" TEXT,
    "cognoms" TEXT,
    "nomComplet" TEXT NOT NULL,
    "clauNom" TEXT NOT NULL,
    "legislatures" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "legislaturesDiputat" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "personal" BOOLEAN NOT NULL DEFAULT false,
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentParlamentari_pkey" PRIMARY KEY ("codi")
);
CREATE INDEX IF NOT EXISTS "ParlamentParlamentari_clauNom_idx" ON "ParlamentParlamentari"("clauNom");

CREATE TABLE IF NOT EXISTS "ParlamentEntitat" (
    "codi" TEXT NOT NULL,
    "descripcio" TEXT NOT NULL,
    "descCurta" TEXT,
    "tipus" TEXT,
    "legislatures" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentEntitat_pkey" PRIMARY KEY ("codi")
);
CREATE INDEX IF NOT EXISTS "ParlamentEntitat_tipus_idx" ON "ParlamentEntitat"("tipus");

CREATE TABLE IF NOT EXISTS "ParlamentCarrecSiap" (
    "codi" TEXT NOT NULL,
    "descripcio" TEXT NOT NULL,
    "descCurta" TEXT,
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentCarrecSiap_pkey" PRIMARY KEY ("codi")
);

CREATE TABLE IF NOT EXISTS "ParlamentTipusExpedient" (
    "tipologia" TEXT NOT NULL,
    "textPredefinit" TEXT,
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentTipusExpedient_pkey" PRIMARY KEY ("tipologia")
);

CREATE TABLE IF NOT EXISTS "ParlamentCodiSiap" (
    "id" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "codi" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "mostres" INTEGER NOT NULL DEFAULT 0,
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentCodiSiap_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentCodiSiap_tipus_codi_key" ON "ParlamentCodiSiap"("tipus", "codi");

CREATE TABLE IF NOT EXISTS "ParlamentAdscripcio" (
    "id" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "personaCodi" TEXT,
    "personaNom" TEXT,
    "tractament" TEXT,
    "entitatCodi" TEXT,
    "entitatNom" TEXT,
    "entitatTipus" TEXT,
    "carrecCodi" TEXT,
    "carrec" TEXT,
    "legislatura" INTEGER,
    "dataAlta" TIMESTAMP(3),
    "dataBaixa" TIMESTAMP(3),
    "motiuAlta" TEXT,
    "motiuBaixa" TEXT,
    "personal" BOOLEAN NOT NULL DEFAULT false,
    "deApi" BOOLEAN NOT NULL DEFAULT false,
    "deCerca" BOOLEAN NOT NULL DEFAULT false,
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentAdscripcio_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentAdscripcio_clau_key" ON "ParlamentAdscripcio"("clau");
CREATE INDEX IF NOT EXISTS "ParlamentAdscripcio_personaCodi_idx" ON "ParlamentAdscripcio"("personaCodi");
CREATE INDEX IF NOT EXISTS "ParlamentAdscripcio_entitatCodi_idx" ON "ParlamentAdscripcio"("entitatCodi");
CREATE INDEX IF NOT EXISTS "ParlamentAdscripcio_legislatura_entitatTipus_idx" ON "ParlamentAdscripcio"("legislatura", "entitatTipus");

ALTER TABLE "ParlamentIniciativa" ADD COLUMN IF NOT EXISTS "videosAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "ParlamentIniciativaVideo" (
    "id" TEXT NOT NULL,
    "iniciativaId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "agrupacio" TEXT,
    "titol" TEXT NOT NULL,
    "categoria" TEXT,
    "descripcio" TEXT,
    "data" TIMESTAMP(3),
    "duradaSeg" INTEGER,
    "signes" BOOLEAN NOT NULL DEFAULT false,
    "keyframe" TEXT,
    "urlHls" TEXT,
    "urlAudio" TEXT,
    "watchityId" TEXT,
    "watchityTipus" TEXT,
    "iniciSeg" INTEGER,
    "fiSeg" INTEGER,
    "paginaAt" TIMESTAMP(3),
    "raw" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentIniciativaVideo_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentIniciativaVideo_iniciativaId_videoId_key" ON "ParlamentIniciativaVideo"("iniciativaId", "videoId");
CREATE INDEX IF NOT EXISTS "ParlamentIniciativaVideo_videoId_idx" ON "ParlamentIniciativaVideo"("videoId");

DO $$ BEGIN
  ALTER TABLE "ParlamentIniciativaVideo" ADD CONSTRAINT "ParlamentIniciativaVideo_iniciativaId_fkey" FOREIGN KEY ("iniciativaId") REFERENCES "ParlamentIniciativa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
