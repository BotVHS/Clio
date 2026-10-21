-- Preparació de comissions informatives: el mateix projecte de preparació pot
-- preparar un ple o una sessió d'una comissió informativa.
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "tipusSessio" TEXT NOT NULL DEFAULT 'PLE';
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "organNom" TEXT;
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "organMembresIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "MunicipiPreparacio" ADD COLUMN IF NOT EXISTS "votPonderat" BOOLEAN NOT NULL DEFAULT false;
