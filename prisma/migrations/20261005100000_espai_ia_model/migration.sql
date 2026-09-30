-- Model d'IA seleccionable per espai municipal (processament de decrets).
ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS "iaModel" TEXT;
ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS "iaAnalista" BOOLEAN NOT NULL DEFAULT false;
