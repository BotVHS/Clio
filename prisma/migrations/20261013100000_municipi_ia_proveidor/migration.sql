-- Configuració municipal: model d'IA per als decrets i les fitxes dels regidors.
ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS "iaProveidor" TEXT NOT NULL DEFAULT 'AUTO';
