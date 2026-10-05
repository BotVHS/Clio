-- Conclusions del ple: segona pàgina dels projectes de preparació (ple ja celebrat).

-- Documents: fase PREPARACIO (dossier de preparació) o CONCLUSIONS (material del ple celebrat)
ALTER TABLE "MunicipiPreparacioDocument" ADD COLUMN IF NOT EXISTS "fase" TEXT NOT NULL DEFAULT 'PREPARACIO';
CREATE INDEX IF NOT EXISTS "MunicipiPreparacioDocument_preparacioId_fase_idx" ON "MunicipiPreparacioDocument"("preparacioId", "fase");

-- Estat de la generació de les conclusions a l'app i notes de l'equip
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "conclusionsEstat" TEXT;
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "conclusionsError" TEXT;
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "conclusionsFase" TEXT;
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "conclusionsNotes" TEXT;

-- Versions de l'informe de conclusions (la darrera és la vigent)
CREATE TABLE IF NOT EXISTS "MunicipiPreparacioConclusio" (
    "id" TEXT NOT NULL,
    "preparacioId" TEXT NOT NULL,
    "contingut" JSONB NOT NULL,
    "origen" TEXT NOT NULL DEFAULT 'APP',
    "model" TEXT,
    "avisos" JSONB,
    "autorId" TEXT,
    "preparacioInformeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiPreparacioConclusio_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPreparacioConclusio_preparacioId_createdAt_idx" ON "MunicipiPreparacioConclusio"("preparacioId", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'MunicipiPreparacioConclusio_preparacioId_fkey') THEN
    ALTER TABLE "MunicipiPreparacioConclusio" ADD CONSTRAINT "MunicipiPreparacioConclusio_preparacioId_fkey"
      FOREIGN KEY ("preparacioId") REFERENCES "MunicipiPreparacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
