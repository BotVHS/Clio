-- Configuració municipal: model d'IA per a les fitxes dels regidors (separat del dels decrets).
ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS "iaProveidorPerfils" TEXT NOT NULL DEFAULT 'AUTO';
