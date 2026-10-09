-- Base de Coneixement del municipi (textos i arxiu de mocions) i preparador de mocions.
-- Idempotent: es pot re-executar sense errors.

CREATE TABLE IF NOT EXISTS "MunicipiConeixementText" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'ALTRE',
    "tema" TEXT,
    "etiquetes" TEXT[],
    "descripcio" TEXT,
    "font" TEXT,
    "data" TIMESTAMP(3),
    "text" TEXT NOT NULL DEFAULT '',
    "caracters" INTEGER NOT NULL DEFAULT 0,
    "pagines" INTEGER,
    "nomFitxer" TEXT,
    "mimeType" TEXT,
    "mida" INTEGER,
    "path" TEXT,
    "origen" TEXT NOT NULL DEFAULT 'APP',
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MunicipiConeixementText_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiMocioArxiu" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'ORDINARIA',
    "presentant" TEXT NOT NULL,
    "grupId" TEXT,
    "signants" TEXT,
    "adherits" TEXT[],
    "dataPresentacio" TIMESTAMP(3),
    "dataPle" TIMESTAMP(3),
    "tema" TEXT,
    "etiquetes" TEXT[],
    "origen" TEXT NOT NULL DEFAULT 'ALTRE_GRUP',
    "municipiOrigen" TEXT,
    "resultat" TEXT NOT NULL DEFAULT 'DESCONEGUT',
    "votacio" JSONB,
    "votacioPerPunts" BOOLEAN NOT NULL DEFAULT false,
    "esmenes" JSONB,
    "resumDebat" TEXT,
    "posicionsGrups" JSONB,
    "compliment" TEXT NOT NULL DEFAULT 'NO_APLICA',
    "seguiment" TEXT,
    "resum" TEXT,
    "acords" TEXT[],
    "enllac" TEXT,
    "pleId" TEXT,
    "notes" TEXT,
    "text" TEXT NOT NULL DEFAULT '',
    "caracters" INTEGER NOT NULL DEFAULT 0,
    "pagines" INTEGER,
    "nomFitxer" TEXT,
    "mimeType" TEXT,
    "mida" INTEGER,
    "path" TEXT,
    "mocioPreparadaId" TEXT,
    "origenRegistre" TEXT NOT NULL DEFAULT 'APP',
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MunicipiMocioArxiu_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiMocio" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "preparacioId" TEXT,
    "titol" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'ORDINARIA',
    "estat" TEXT NOT NULL DEFAULT 'IDEA',
    "objectiu" TEXT,
    "instruccions" TEXT,
    "justificacioUrgencia" TEXT,
    "tema" TEXT,
    "ambits" TEXT[],
    "etiquetes" TEXT[],
    "signants" TEXT,
    "grupsConjunts" TEXT[],
    "numeroRegistre" TEXT,
    "dataPle" TIMESTAMP(3),
    "dataLimit" TIMESTAMP(3),
    "dataPresentacio" TIMESTAMP(3),
    "exposicioMotius" TEXT NOT NULL DEFAULT '',
    "acords" TEXT[],
    "trasllats" TEXT[],
    "resultat" TEXT,
    "votacio" JSONB,
    "esmenesRebudes" JSONB,
    "notesDebat" TEXT,
    "contextTextIds" TEXT[],
    "contextMocioIds" TEXT[],
    "analisi" JSONB,
    "analisiAt" TIMESTAMP(3),
    "argumentari" JSONB,
    "argumentariAt" TIMESTAMP(3),
    "comunicacio" JSONB,
    "comunicacioAt" TIMESTAMP(3),
    "esmenesPrevistes" JSONB,
    "esmenesPrevistesAt" TIMESTAMP(3),
    "iaEstat" TEXT,
    "iaOperacio" TEXT,
    "iaFase" TEXT,
    "iaError" TEXT,
    "mocioArxiuId" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MunicipiMocio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiMocioVersio" (
    "id" TEXT NOT NULL,
    "mocioId" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "titol" TEXT NOT NULL,
    "exposicioMotius" TEXT NOT NULL,
    "acords" TEXT[],
    "trasllats" TEXT[],
    "origen" TEXT NOT NULL DEFAULT 'MANUAL',
    "nota" TEXT,
    "model" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MunicipiMocioVersio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiMocioAdjunt" (
    "id" TEXT NOT NULL,
    "mocioId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'CONTEXT',
    "text" TEXT NOT NULL DEFAULT '',
    "caracters" INTEGER NOT NULL DEFAULT 0,
    "mimeType" TEXT,
    "mida" INTEGER,
    "path" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MunicipiMocioAdjunt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "MunicipiMocioConfig" (
    "espaiId" TEXT NOT NULL,
    "nomOficial" TEXT,
    "diesPresentacio" INTEGER NOT NULL DEFAULT 7,
    "horesEsmenes" INTEGER NOT NULL DEFAULT 24,
    "limitPerGrup" INTEGER,
    "minutsIntervencio" INTEGER NOT NULL DEFAULT 5,
    "formulaPresentacio" TEXT,
    "trasllatsHabituals" TEXT[],
    "notesRom" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MunicipiMocioConfig_pkey" PRIMARY KEY ("espaiId")
);

CREATE INDEX IF NOT EXISTS "MunicipiConeixementText_espaiId_updatedAt_idx" ON "MunicipiConeixementText"("espaiId", "updatedAt");

CREATE INDEX IF NOT EXISTS "MunicipiMocioArxiu_espaiId_dataPle_idx" ON "MunicipiMocioArxiu"("espaiId", "dataPle");

CREATE INDEX IF NOT EXISTS "MunicipiMocioArxiu_espaiId_updatedAt_idx" ON "MunicipiMocioArxiu"("espaiId", "updatedAt");

CREATE INDEX IF NOT EXISTS "MunicipiMocio_espaiId_updatedAt_idx" ON "MunicipiMocio"("espaiId", "updatedAt");

CREATE INDEX IF NOT EXISTS "MunicipiMocio_preparacioId_idx" ON "MunicipiMocio"("preparacioId");

CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiMocioVersio_mocioId_numero_key" ON "MunicipiMocioVersio"("mocioId", "numero");

CREATE INDEX IF NOT EXISTS "MunicipiMocioAdjunt_mocioId_idx" ON "MunicipiMocioAdjunt"("mocioId");

DO $$ BEGIN
  ALTER TABLE "MunicipiConeixementText" ADD CONSTRAINT "MunicipiConeixementText_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiMocioArxiu" ADD CONSTRAINT "MunicipiMocioArxiu_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiMocio" ADD CONSTRAINT "MunicipiMocio_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiMocioVersio" ADD CONSTRAINT "MunicipiMocioVersio_mocioId_fkey" FOREIGN KEY ("mocioId") REFERENCES "MunicipiMocio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiMocioAdjunt" ADD CONSTRAINT "MunicipiMocioAdjunt_mocioId_fkey" FOREIGN KEY ("mocioId") REFERENCES "MunicipiMocio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MunicipiMocioConfig" ADD CONSTRAINT "MunicipiMocioConfig_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Permís nou `coneixement` als rols existents: el mateix nivell que tenien a
-- «Preparar el ple» (si encara no el tenen). L'absència equival a NONE.
UPDATE "MunicipiRol"
SET "permisos" = jsonb_set("permisos"::jsonb, '{coneixement}', to_jsonb(COALESCE("permisos"::jsonb ->> 'preparacio', 'NONE')))
WHERE NOT ("permisos"::jsonb ? 'coneixement');
