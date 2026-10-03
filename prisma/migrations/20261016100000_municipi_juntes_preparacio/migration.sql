-- Junta de Govern Local i preparació del ple.
ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS "iaProveidorPreparacio" TEXT NOT NULL DEFAULT 'AUTO';

CREATE TABLE IF NOT EXISTS "MunicipiJunta" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "numero" TEXT,
    "data" TIMESTAMP(3) NOT NULL,
    "tipusConvocatoria" TEXT,
    "durada" TEXT,
    "lloc" TEXT,
    "assistents" JSONB,
    "excusats" JSONB,
    "text" TEXT,
    "fitxerNom" TEXT,
    "path" TEXT,
    "mida" INTEGER,
    "pagines" INTEGER,
    "contingutHash" TEXT,
    "numAcords" INTEGER NOT NULL DEFAULT 0,
    "importTotal" DOUBLE PRECISION,
    "resum" TEXT,
    "iaEstat" TEXT,
    "iaError" TEXT,
    "iaModel" TEXT,
    "iaAt" TIMESTAMP(3),
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiJunta_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiJunta_espaiId_data_idx" ON "MunicipiJunta"("espaiId", "data");
CREATE INDEX IF NOT EXISTS "MunicipiJunta_espaiId_contingutHash_idx" ON "MunicipiJunta"("espaiId", "contingutHash");
ALTER TABLE "MunicipiJunta" ADD CONSTRAINT "MunicipiJunta_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "MunicipiJuntaAcord" (
    "id" TEXT NOT NULL,
    "juntaId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "seccio" TEXT,
    "seccioTitol" TEXT,
    "expedient" TEXT,
    "titol" TEXT NOT NULL,
    "resultat" TEXT,
    "tipusVotacio" TEXT,
    "tipusMajoria" TEXT,
    "vots" JSONB,
    "text" TEXT NOT NULL,
    "resolucio" TEXT,
    "importTotal" DOUBLE PRECISION,
    "beneficiaris" TEXT[],
    "categoria" TEXT,
    "resum" TEXT,
    "rellevancia" INTEGER,
    "ia" JSONB,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "embeddingAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiJuntaAcord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiJuntaAcord_juntaId_ordre_idx" ON "MunicipiJuntaAcord"("juntaId", "ordre");
CREATE INDEX IF NOT EXISTS "MunicipiJuntaAcord_espaiId_categoria_idx" ON "MunicipiJuntaAcord"("espaiId", "categoria");
CREATE INDEX IF NOT EXISTS "MunicipiJuntaAcord_espaiId_expedient_idx" ON "MunicipiJuntaAcord"("espaiId", "expedient");
ALTER TABLE "MunicipiJuntaAcord" ADD CONSTRAINT "MunicipiJuntaAcord_juntaId_fkey" FOREIGN KEY ("juntaId") REFERENCES "MunicipiJunta"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MunicipiJuntaAcord" ADD CONSTRAINT "MunicipiJuntaAcord_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "MunicipiPreparacio" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "dataPle" TIMESTAMP(3),
    "estat" TEXT NOT NULL DEFAULT 'ESBORRANY',
    "ordreDia" TEXT,
    "notes" TEXT,
    "decretIds" TEXT[],
    "juntaIds" TEXT[],
    "acordIds" TEXT[],
    "compromisIds" TEXT[],
    "pleId" TEXT,
    "informeEstat" TEXT,
    "informeError" TEXT,
    "informeFase" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiPreparacio_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPreparacio_espaiId_updatedAt_idx" ON "MunicipiPreparacio"("espaiId", "updatedAt");
ALTER TABLE "MunicipiPreparacio" ADD CONSTRAINT "MunicipiPreparacio_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "MunicipiPreparacioDocument" (
    "id" TEXT NOT NULL,
    "preparacioId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'MOCIO',
    "nom" TEXT NOT NULL,
    "grupId" TEXT,
    "mimeType" TEXT,
    "mida" INTEGER,
    "path" TEXT,
    "text" TEXT,
    "caracters" INTEGER NOT NULL DEFAULT 0,
    "pagines" INTEGER,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiPreparacioDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPreparacioDocument_preparacioId_idx" ON "MunicipiPreparacioDocument"("preparacioId");
ALTER TABLE "MunicipiPreparacioDocument" ADD CONSTRAINT "MunicipiPreparacioDocument_preparacioId_fkey" FOREIGN KEY ("preparacioId") REFERENCES "MunicipiPreparacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "MunicipiPreparacioInforme" (
    "id" TEXT NOT NULL,
    "preparacioId" TEXT NOT NULL,
    "contingut" JSONB NOT NULL,
    "origen" TEXT NOT NULL DEFAULT 'APP',
    "model" TEXT,
    "avisos" JSONB,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiPreparacioInforme_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPreparacioInforme_preparacioId_createdAt_idx" ON "MunicipiPreparacioInforme"("preparacioId", "createdAt");
ALTER TABLE "MunicipiPreparacioInforme" ADD CONSTRAINT "MunicipiPreparacioInforme_preparacioId_fkey" FOREIGN KEY ("preparacioId") REFERENCES "MunicipiPreparacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "MunicipiPreparacioMissatge" (
    "id" TEXT NOT NULL,
    "preparacioId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "model" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiPreparacioMissatge_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPreparacioMissatge_preparacioId_createdAt_idx" ON "MunicipiPreparacioMissatge"("preparacioId", "createdAt");
ALTER TABLE "MunicipiPreparacioMissatge" ADD CONSTRAINT "MunicipiPreparacioMissatge_preparacioId_fkey" FOREIGN KEY ("preparacioId") REFERENCES "MunicipiPreparacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
