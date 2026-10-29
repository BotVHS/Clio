-- Reunions de l'espai municipal (fitxa, participants, grups de parlants, recursos,
-- gravació/transcripció, informes IA i accés restringit).
ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS "iaProveidorReunions" TEXT NOT NULL DEFAULT 'AUTO';

CREATE TABLE IF NOT EXISTS "MunicipiReunio" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'GOVERN',
    "estat" TEXT NOT NULL DEFAULT 'PLANIFICADA',
    "dataInici" TIMESTAMP(3),
    "duradaPrevistaMin" INTEGER,
    "format" TEXT NOT NULL DEFAULT 'PRESENCIAL',
    "lloc" TEXT,
    "enllac" TEXT,
    "convocant" TEXT,
    "convocantDetall" TEXT,
    "objectiu" TEXT,
    "context" TEXT,
    "temes" JSONB,
    "resultatDesitjat" TEXT,
    "liniesVermelles" TEXT,
    "instruccionsIA" TEXT,
    "notesResultat" TEXT,
    "idioma" TEXT NOT NULL DEFAULT 'ca',
    "etiquetes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "pleId" TEXT,
    "preparacioId" TEXT,
    "puntOrdreDia" TEXT,
    "reunioAnteriorId" TEXT,
    "visibilitat" TEXT NOT NULL DEFAULT 'EQUIP',
    "consentimentGravacio" BOOLEAN NOT NULL DEFAULT false,
    "autorId" TEXT,
    "analisiEstat" TEXT,
    "analisiError" TEXT,
    "analisiFase" TEXT,
    "conclusionsEstat" TEXT,
    "conclusionsError" TEXT,
    "conclusionsFase" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiReunio_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiReunio_espaiId_dataInici_idx" ON "MunicipiReunio"("espaiId", "dataInici");
CREATE INDEX IF NOT EXISTS "MunicipiReunio_espaiId_updatedAt_idx" ON "MunicipiReunio"("espaiId", "updatedAt");
CREATE INDEX IF NOT EXISTS "MunicipiReunio_pleId_idx" ON "MunicipiReunio"("pleId");
CREATE INDEX IF NOT EXISTS "MunicipiReunio_preparacioId_idx" ON "MunicipiReunio"("preparacioId");

CREATE TABLE IF NOT EXISTS "MunicipiReunioGrupParlants" (
    "id" TEXT NOT NULL,
    "reunioId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#64748b',
    "bandol" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiReunioGrupParlants_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiReunioGrupParlants_reunioId_idx" ON "MunicipiReunioGrupParlants"("reunioId");

CREATE TABLE IF NOT EXISTS "MunicipiReunioParticipant" (
    "id" TEXT NOT NULL,
    "reunioId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'EXTERN',
    "regidorId" TEXT,
    "userId" TEXT,
    "nom" TEXT NOT NULL,
    "carrec" TEXT,
    "entitat" TEXT,
    "rolExtern" TEXT,
    "bandol" TEXT NOT NULL DEFAULT 'EXTERN',
    "grupMunicipalId" TEXT,
    "grupParlantsId" TEXT,
    "previst" BOOLEAN NOT NULL DEFAULT true,
    "assistencia" TEXT NOT NULL DEFAULT 'DESCONEGUDA',
    "color" TEXT,
    "notes" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiReunioParticipant_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiReunioParticipant_reunioId_regidorId_key" ON "MunicipiReunioParticipant"("reunioId", "regidorId");
CREATE INDEX IF NOT EXISTS "MunicipiReunioParticipant_reunioId_ordre_idx" ON "MunicipiReunioParticipant"("reunioId", "ordre");
CREATE INDEX IF NOT EXISTS "MunicipiReunioParticipant_regidorId_idx" ON "MunicipiReunioParticipant"("regidorId");

CREATE TABLE IF NOT EXISTS "MunicipiReunioRecurs" (
    "id" TEXT NOT NULL,
    "reunioId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "fase" TEXT NOT NULL DEFAULT 'PREPARACIO',
    "tipus" TEXT NOT NULL,
    "refId" TEXT,
    "refRang" JSONB,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "url" TEXT,
    "mimeType" TEXT,
    "mida" INTEGER,
    "path" TEXT,
    "text" TEXT,
    "caracters" INTEGER NOT NULL DEFAULT 0,
    "pagines" INTEGER,
    "incloure" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiReunioRecurs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiReunioRecurs_reunioId_fase_idx" ON "MunicipiReunioRecurs"("reunioId", "fase");
CREATE INDEX IF NOT EXISTS "MunicipiReunioRecurs_espaiId_tipus_refId_idx" ON "MunicipiReunioRecurs"("espaiId", "tipus", "refId");

CREATE TABLE IF NOT EXISTS "MunicipiReunioGravacio" (
    "id" TEXT NOT NULL,
    "reunioId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'SENSE_AUDIO',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "fase" TEXT,
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "idioma" TEXT,
    "parlantsMin" INTEGER,
    "parlantsMax" INTEGER,
    "retallInici" DOUBLE PRECISION,
    "retallFi" DOUBLE PRECISION,
    "gravacioIniciAt" TIMESTAMP(3),
    "audioPath" TEXT,
    "audioFormat" TEXT,
    "audioMida" INTEGER,
    "duradaSegons" DOUBLE PRECISION,
    "enviamentPath" TEXT,
    "audioToken" TEXT,
    "audioTokenExpira" TIMESTAMP(3),
    "conservarAudio" BOOLEAN NOT NULL DEFAULT false,
    "audioEsborratAt" TIMESTAMP(3),
    "runpodJobId" TEXT,
    "transcripcio" JSONB,
    "parlantsParticipants" JSONB,
    "segmentsParticipants" JSONB,
    "paraules" JSONB,
    "numSegments" INTEGER,
    "numParlants" INTEGER,
    "versio" INTEGER NOT NULL DEFAULT 0,
    "iniciatAt" TIMESTAMP(3),
    "completatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiReunioGravacio_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiReunioGravacio_reunioId_key" ON "MunicipiReunioGravacio"("reunioId");
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiReunioGravacio_audioToken_key" ON "MunicipiReunioGravacio"("audioToken");
CREATE INDEX IF NOT EXISTS "MunicipiReunioGravacio_estat_idx" ON "MunicipiReunioGravacio"("estat");
CREATE INDEX IF NOT EXISTS "MunicipiReunioGravacio_espaiId_idx" ON "MunicipiReunioGravacio"("espaiId");

CREATE TABLE IF NOT EXISTS "MunicipiReunioAudio" (
    "id" TEXT NOT NULL,
    "gravacioId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "nom" TEXT NOT NULL,
    "mimeType" TEXT,
    "mida" INTEGER NOT NULL,
    "path" TEXT,
    "duradaSegons" DOUBLE PRECISION,
    "codec" TEXT,
    "teVideo" BOOLEAN NOT NULL DEFAULT false,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiReunioAudio_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiReunioAudio_gravacioId_ordre_idx" ON "MunicipiReunioAudio"("gravacioId", "ordre");

CREATE TABLE IF NOT EXISTS "MunicipiReunioGravacioArxiu" (
    "id" TEXT NOT NULL,
    "gravacioId" TEXT NOT NULL,
    "transcripcio" JSONB NOT NULL,
    "parlantsParticipants" JSONB,
    "segmentsParticipants" JSONB,
    "versio" INTEGER NOT NULL,
    "motiu" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiReunioGravacioArxiu_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiReunioGravacioArxiu_gravacioId_createdAt_idx" ON "MunicipiReunioGravacioArxiu"("gravacioId", "createdAt");

CREATE TABLE IF NOT EXISTS "MunicipiReunioInforme" (
    "id" TEXT NOT NULL,
    "reunioId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "contingut" JSONB NOT NULL,
    "origen" TEXT NOT NULL DEFAULT 'APP',
    "model" TEXT,
    "avisos" JSONB,
    "calculat" JSONB,
    "fonts" JSONB,
    "previaId" TEXT,
    "versioTranscripcio" INTEGER,
    "verificacions" JSONB,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiReunioInforme_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiReunioInforme_reunioId_tipus_createdAt_idx" ON "MunicipiReunioInforme"("reunioId", "tipus", "createdAt");

CREATE TABLE IF NOT EXISTS "MunicipiReunioAcces" (
    "id" TEXT NOT NULL,
    "reunioId" TEXT NOT NULL,
    "membreId" TEXT NOT NULL,
    "nivell" TEXT NOT NULL DEFAULT 'VIEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiReunioAcces_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiReunioAcces_reunioId_membreId_key" ON "MunicipiReunioAcces"("reunioId", "membreId");
CREATE INDEX IF NOT EXISTS "MunicipiReunioAcces_membreId_idx" ON "MunicipiReunioAcces"("membreId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunio_espaiId_fkey') THEN
    ALTER TABLE "MunicipiReunio" ADD CONSTRAINT "MunicipiReunio_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunio_pleId_fkey') THEN
    ALTER TABLE "MunicipiReunio" ADD CONSTRAINT "MunicipiReunio_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunio_preparacioId_fkey') THEN
    ALTER TABLE "MunicipiReunio" ADD CONSTRAINT "MunicipiReunio_preparacioId_fkey" FOREIGN KEY ("preparacioId") REFERENCES "MunicipiPreparacio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunio_reunioAnteriorId_fkey') THEN
    ALTER TABLE "MunicipiReunio" ADD CONSTRAINT "MunicipiReunio_reunioAnteriorId_fkey" FOREIGN KEY ("reunioAnteriorId") REFERENCES "MunicipiReunio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioGrupParlants_reunioId_fkey') THEN
    ALTER TABLE "MunicipiReunioGrupParlants" ADD CONSTRAINT "MunicipiReunioGrupParlants_reunioId_fkey" FOREIGN KEY ("reunioId") REFERENCES "MunicipiReunio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioParticipant_reunioId_fkey') THEN
    ALTER TABLE "MunicipiReunioParticipant" ADD CONSTRAINT "MunicipiReunioParticipant_reunioId_fkey" FOREIGN KEY ("reunioId") REFERENCES "MunicipiReunio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioParticipant_regidorId_fkey') THEN
    ALTER TABLE "MunicipiReunioParticipant" ADD CONSTRAINT "MunicipiReunioParticipant_regidorId_fkey" FOREIGN KEY ("regidorId") REFERENCES "MunicipiRegidor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioParticipant_grupParlantsId_fkey') THEN
    ALTER TABLE "MunicipiReunioParticipant" ADD CONSTRAINT "MunicipiReunioParticipant_grupParlantsId_fkey" FOREIGN KEY ("grupParlantsId") REFERENCES "MunicipiReunioGrupParlants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioRecurs_reunioId_fkey') THEN
    ALTER TABLE "MunicipiReunioRecurs" ADD CONSTRAINT "MunicipiReunioRecurs_reunioId_fkey" FOREIGN KEY ("reunioId") REFERENCES "MunicipiReunio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioGravacio_reunioId_fkey') THEN
    ALTER TABLE "MunicipiReunioGravacio" ADD CONSTRAINT "MunicipiReunioGravacio_reunioId_fkey" FOREIGN KEY ("reunioId") REFERENCES "MunicipiReunio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioAudio_gravacioId_fkey') THEN
    ALTER TABLE "MunicipiReunioAudio" ADD CONSTRAINT "MunicipiReunioAudio_gravacioId_fkey" FOREIGN KEY ("gravacioId") REFERENCES "MunicipiReunioGravacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioGravacioArxiu_gravacioId_fkey') THEN
    ALTER TABLE "MunicipiReunioGravacioArxiu" ADD CONSTRAINT "MunicipiReunioGravacioArxiu_gravacioId_fkey" FOREIGN KEY ("gravacioId") REFERENCES "MunicipiReunioGravacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioInforme_reunioId_fkey') THEN
    ALTER TABLE "MunicipiReunioInforme" ADD CONSTRAINT "MunicipiReunioInforme_reunioId_fkey" FOREIGN KEY ("reunioId") REFERENCES "MunicipiReunio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioAcces_reunioId_fkey') THEN
    ALTER TABLE "MunicipiReunioAcces" ADD CONSTRAINT "MunicipiReunioAcces_reunioId_fkey" FOREIGN KEY ("reunioId") REFERENCES "MunicipiReunio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiReunioAcces_membreId_fkey') THEN
    ALTER TABLE "MunicipiReunioAcces" ADD CONSTRAINT "MunicipiReunioAcces_membreId_fkey" FOREIGN KEY ("membreId") REFERENCES "MunicipiMembre"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
