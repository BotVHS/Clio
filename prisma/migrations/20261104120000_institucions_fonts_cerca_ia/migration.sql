-- Institucions: noves fonts (PSCP/RPC, RAISC, convenis, liquidació, deute), alertes,
-- cerca universal (chunks + embeddings), tasques de fons i configuració.
-- Migració idempotent (es pot tornar a aplicar sense errors).

ALTER TABLE "Diputacio" ADD COLUMN IF NOT EXISTS "actiu" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "comarca" TEXT,
ADD COLUMN IF NOT EXISTS "config" JSONB,
ADD COLUMN IF NOT EXISTS "nomRaisc" TEXT,
ADD COLUMN IF NOT EXISTS "ordre" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN IF NOT EXISTS "provincia" TEXT,
ADD COLUMN IF NOT EXISTS "tipus" TEXT NOT NULL DEFAULT 'DIPUTACIO';

ALTER TABLE "DiputacioRetribucio" ADD COLUMN IF NOT EXISTS "dedicacioPct" INTEGER,
ADD COLUMN IF NOT EXISTS "notes" TEXT,
ADD COLUMN IF NOT EXISTS "tipus" TEXT NOT NULL DEFAULT 'ELECTE';

ALTER TABLE "DiputacioPressupost" ADD COLUMN IF NOT EXISTS "clau" TEXT,
ADD COLUMN IF NOT EXISTS "fase" TEXT NOT NULL DEFAULT 'APROVAT',
ADD COLUMN IF NOT EXISTS "importPagat" DECIMAL(65,30),
ADD COLUMN IF NOT EXISTS "importPrevist" DECIMAL(65,30),
ADD COLUMN IF NOT EXISTS "nivell" INTEGER,
ADD COLUMN IF NOT EXISTS "tipusPartida" TEXT NOT NULL DEFAULT 'D';

ALTER TABLE "DiputacioLicitacio" ADD COLUMN IF NOT EXISTS "codiCpv" TEXT,
ADD COLUMN IF NOT EXISTS "dataFormalitzacio" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "durada" TEXT,
ADD COLUMN IF NOT EXISTS "externalId" TEXT,
ADD COLUMN IF NOT EXISTS "font" TEXT NOT NULL DEFAULT 'PSCP',
ADD COLUMN IF NOT EXISTS "importSenseIva" DECIMAL(65,30),
ADD COLUMN IF NOT EXISTS "indexatAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "lot" TEXT,
ADD COLUMN IF NOT EXISTS "nifAdjudicatari" TEXT,
ADD COLUMN IF NOT EXISTS "ofertesRebudes" INTEGER,
ADD COLUMN IF NOT EXISTS "organ" TEXT,
ADD COLUMN IF NOT EXISTS "pressupostLicitacio" DECIMAL(65,30),
ADD COLUMN IF NOT EXISTS "procediment" TEXT,
ADD COLUMN IF NOT EXISTS "raw" JSONB,
ADD COLUMN IF NOT EXISTS "resumIa" TEXT,
ADD COLUMN IF NOT EXISTS "tipusContracte" TEXT,
ADD COLUMN IF NOT EXISTS "valorEstimat" DECIMAL(65,30);

ALTER TABLE "DiputacioActa" ADD COLUMN IF NOT EXISTS "iaAnalisi" JSONB,
ADD COLUMN IF NOT EXISTS "iaAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "iaModel" TEXT,
ADD COLUMN IF NOT EXISTS "indexatAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "paginaUrl" TEXT,
ADD COLUMN IF NOT EXISTS "textError" TEXT,
ADD COLUMN IF NOT EXISTS "tipusDocument" TEXT NOT NULL DEFAULT 'ACTA';

ALTER TABLE "DiputacioAgendaEntry" ADD COLUMN IF NOT EXISTS "descripcio" TEXT,
ADD COLUMN IF NOT EXISTS "url" TEXT;

ALTER TABLE "DiputacioSyncLog" ADD COLUMN IF NOT EXISTS "detall" JSONB,
ADD COLUMN IF NOT EXISTS "mode" TEXT;

CREATE TABLE IF NOT EXISTS "DiputacioSubvencio" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "organ" TEXT,
    "convocatoria" TEXT,
    "objecte" TEXT,
    "beneficiari" TEXT,
    "nifBeneficiari" TEXT,
    "tipusBeneficiari" TEXT,
    "import" DECIMAL(65,30),
    "dataConcessio" TIMESTAMP(3),
    "any" INTEGER,
    "finalitat" TEXT,
    "instrument" TEXT,
    "codiBdns" TEXT,
    "codiRaisc" TEXT,
    "basesUrl" TEXT,
    "raw" JSONB,
    "indexatAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioSubvencio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiputacioConveni" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "objecte" TEXT,
    "materia" TEXT,
    "seccio" TEXT,
    "signants" TEXT,
    "dataSignatura" TIMESTAMP(3),
    "dataVigencia" TIMESTAMP(3),
    "vigent" BOOLEAN,
    "aportacio" DECIMAL(65,30),
    "pdfUrl" TEXT,
    "raw" JSONB,
    "indexatAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioConveni_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiputacioDeute" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "any" INTEGER NOT NULL,
    "deuteViu" DECIMAL(65,30) NOT NULL,
    "cens" INTEGER,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioDeute_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstitucioFontEstat" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "dataset" TEXT NOT NULL,
    "cursor" TEXT,
    "ultimIntent" TIMESTAMP(3),
    "ultimOk" TIMESTAMP(3),
    "ultimError" TEXT,
    "errorsConsecutius" INTEGER NOT NULL DEFAULT 0,
    "registres" INTEGER NOT NULL DEFAULT 0,
    "backfillComplet" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstitucioFontEstat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstitucioAlerta" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "regla" TEXT NOT NULL,
    "severitat" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT NOT NULL,
    "import" DECIMAL(65,30),
    "data" TIMESTAMP(3),
    "entitat" TEXT,
    "refs" JSONB,
    "dades" JSONB,
    "clau" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'NOVA',
    "redaccioIa" TEXT,
    "iaAt" TIMESTAMP(3),
    "revisatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstitucioAlerta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstitucioChunk" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "refId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "embeddingAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstitucioChunk_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstitucionsTasca" (
    "id" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'EN_CURS',
    "params" JSONB,
    "fase" TEXT,
    "total" INTEGER NOT NULL DEFAULT 0,
    "fet" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "missatge" TEXT,
    "log" JSONB,
    "resultat" JSONB,
    "userId" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "heartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "InstitucionsTasca_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstitucionsConfig" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "iaProveidor" TEXT NOT NULL DEFAULT 'AUTO',
    "limitIaDiari" INTEGER NOT NULL DEFAULT 300,
    "limitEmbeddingsDiari" INTEGER NOT NULL DEFAULT 20000,
    "autoAnalisi" BOOLEAN NOT NULL DEFAULT false,
    "llindarMenor" INTEGER NOT NULL DEFAULT 15000,
    "llindarMenorObres" INTEGER NOT NULL DEFAULT 40000,
    "categoriesTematiques" JSONB,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstitucionsConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstitucionsUsDiari" (
    "dia" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "n" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "InstitucionsUsDiari_pkey" PRIMARY KEY ("dia","tipus")
);

CREATE TABLE IF NOT EXISTS "InstitucionsCercaGuardada" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "q" TEXT NOT NULL,
    "filtres" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstitucionsCercaGuardada_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DiputacioSubvencio_diputacioId_dataConcessio_idx" ON "DiputacioSubvencio"("diputacioId", "dataConcessio");

CREATE INDEX IF NOT EXISTS "DiputacioSubvencio_diputacioId_beneficiari_idx" ON "DiputacioSubvencio"("diputacioId", "beneficiari");

CREATE INDEX IF NOT EXISTS "DiputacioSubvencio_nifBeneficiari_idx" ON "DiputacioSubvencio"("nifBeneficiari");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioSubvencio_diputacioId_externalId_key" ON "DiputacioSubvencio"("diputacioId", "externalId");

CREATE INDEX IF NOT EXISTS "DiputacioConveni_diputacioId_dataSignatura_idx" ON "DiputacioConveni"("diputacioId", "dataSignatura");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioConveni_diputacioId_externalId_key" ON "DiputacioConveni"("diputacioId", "externalId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioDeute_diputacioId_any_key" ON "DiputacioDeute"("diputacioId", "any");

CREATE UNIQUE INDEX IF NOT EXISTS "InstitucioFontEstat_diputacioId_dataset_key" ON "InstitucioFontEstat"("diputacioId", "dataset");

CREATE UNIQUE INDEX IF NOT EXISTS "InstitucioAlerta_clau_key" ON "InstitucioAlerta"("clau");

CREATE INDEX IF NOT EXISTS "InstitucioAlerta_diputacioId_estat_idx" ON "InstitucioAlerta"("diputacioId", "estat");

CREATE INDEX IF NOT EXISTS "InstitucioAlerta_regla_idx" ON "InstitucioAlerta"("regla");

CREATE INDEX IF NOT EXISTS "InstitucioAlerta_createdAt_idx" ON "InstitucioAlerta"("createdAt");

CREATE INDEX IF NOT EXISTS "InstitucioChunk_diputacioId_tipus_idx" ON "InstitucioChunk"("diputacioId", "tipus");

CREATE INDEX IF NOT EXISTS "InstitucioChunk_refId_idx" ON "InstitucioChunk"("refId");

CREATE INDEX IF NOT EXISTS "InstitucionsTasca_tipus_startedAt_idx" ON "InstitucionsTasca"("tipus", "startedAt");

CREATE INDEX IF NOT EXISTS "InstitucionsTasca_estat_idx" ON "InstitucionsTasca"("estat");

CREATE INDEX IF NOT EXISTS "InstitucionsCercaGuardada_userId_idx" ON "InstitucionsCercaGuardada"("userId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioPressupost_diputacioId_clau_key" ON "DiputacioPressupost"("diputacioId", "clau");

CREATE INDEX IF NOT EXISTS "DiputacioLicitacio_diputacioId_dataAdjudicacio_idx" ON "DiputacioLicitacio"("diputacioId", "dataAdjudicacio");

CREATE INDEX IF NOT EXISTS "DiputacioLicitacio_diputacioId_adjudicatari_idx" ON "DiputacioLicitacio"("diputacioId", "adjudicatari");

CREATE INDEX IF NOT EXISTS "DiputacioLicitacio_nifAdjudicatari_idx" ON "DiputacioLicitacio"("nifAdjudicatari");

CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioLicitacio_diputacioId_externalId_key" ON "DiputacioLicitacio"("diputacioId", "externalId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DiputacioSubvencio_diputacioId_fkey') THEN
    ALTER TABLE "DiputacioSubvencio" ADD CONSTRAINT "DiputacioSubvencio_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DiputacioConveni_diputacioId_fkey') THEN
    ALTER TABLE "DiputacioConveni" ADD CONSTRAINT "DiputacioConveni_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DiputacioDeute_diputacioId_fkey') THEN
    ALTER TABLE "DiputacioDeute" ADD CONSTRAINT "DiputacioDeute_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InstitucioFontEstat_diputacioId_fkey') THEN
    ALTER TABLE "InstitucioFontEstat" ADD CONSTRAINT "InstitucioFontEstat_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InstitucioAlerta_diputacioId_fkey') THEN
    ALTER TABLE "InstitucioAlerta" ADD CONSTRAINT "InstitucioAlerta_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InstitucioChunk_diputacioId_fkey') THEN
    ALTER TABLE "InstitucioChunk" ADD CONSTRAINT "InstitucioChunk_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
