-- Espais municipals compartimentats: cada municipi és un espai tancat amb
-- membres explícits (usuaris de Clio o comptes exclusius) i rols propis.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "municipiOnly" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "EspaiMunicipal" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EspaiMunicipal_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "EspaiMunicipal_slug_key" ON "EspaiMunicipal"("slug");

CREATE TABLE IF NOT EXISTS "MunicipiRol" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "permisos" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiRol_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiRol_espaiId_nom_key" ON "MunicipiRol"("espaiId", "nom");
CREATE INDEX IF NOT EXISTS "MunicipiRol_espaiId_idx" ON "MunicipiRol"("espaiId");

CREATE TABLE IF NOT EXISTS "MunicipiMembre" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rolId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiMembre_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiMembre_espaiId_userId_key" ON "MunicipiMembre"("espaiId", "userId");
CREATE INDEX IF NOT EXISTS "MunicipiMembre_userId_idx" ON "MunicipiMembre"("userId");
CREATE INDEX IF NOT EXISTS "MunicipiMembre_rolId_idx" ON "MunicipiMembre"("rolId");

DO $$ BEGIN
  ALTER TABLE "MunicipiRol" ADD CONSTRAINT "MunicipiRol_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiMembre" ADD CONSTRAINT "MunicipiMembre_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiMembre" ADD CONSTRAINT "MunicipiMembre_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiMembre" ADD CONSTRAINT "MunicipiMembre_rolId_fkey" FOREIGN KEY ("rolId") REFERENCES "MunicipiRol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Decrets: passen a pertànyer a un espai. Els decrets ja importats es mouen a
-- un espai "general" (sense membres: un administrador hi ha d'afegir qui calgui).
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "espaiId" TEXT;

DO $$
DECLARE
  espai_id TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM "MunicipiDecret" WHERE "espaiId" IS NULL) THEN
    SELECT "id" INTO espai_id FROM "EspaiMunicipal" WHERE "slug" = 'general';
    IF espai_id IS NULL THEN
      espai_id := gen_random_uuid()::text;
      INSERT INTO "EspaiMunicipal" ("id", "slug", "nom", "descripcio", "actiu", "createdAt", "updatedAt")
      VALUES (espai_id, 'general', 'General', 'Decrets importats abans de la compartimentació per municipis', true, now(), now());
      INSERT INTO "MunicipiRol" ("id", "espaiId", "nom", "descripcio", "sistema", "permisos", "createdAt", "updatedAt") VALUES
        (gen_random_uuid()::text, espai_id, 'Administrador', 'Accés complet al municipi, inclosa la gestió d''usuaris i permisos', true,
         '{"decrets":"EDIT","decrets.analisi":"EDIT","decrets.eliminar":"EDIT","membres":"EDIT","permisos":"EDIT"}'::jsonb, now(), now()),
        (gen_random_uuid()::text, espai_id, 'Assessor', 'Treballa els decrets (importar, processar i analitzar) sense gestionar l''espai', false,
         '{"decrets":"EDIT","decrets.analisi":"EDIT","decrets.eliminar":"NONE","membres":"VIEW","permisos":"NONE"}'::jsonb, now(), now()),
        (gen_random_uuid()::text, espai_id, 'Consulta', 'Només lectura dels decrets', false,
         '{"decrets":"VIEW","decrets.analisi":"NONE","decrets.eliminar":"NONE","membres":"NONE","permisos":"NONE"}'::jsonb, now(), now());
    END IF;
    UPDATE "MunicipiDecret" SET "espaiId" = espai_id WHERE "espaiId" IS NULL;
  END IF;
END $$;

ALTER TABLE "MunicipiDecret" ALTER COLUMN "espaiId" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "MunicipiDecret_espaiId_data_idx" ON "MunicipiDecret"("espaiId", "data");
DO $$ BEGIN
  ALTER TABLE "MunicipiDecret" ADD CONSTRAINT "MunicipiDecret_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
