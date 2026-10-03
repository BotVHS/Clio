-- Anàlisi IA: transversal evolutiva (indicadors calculats, grup propi) i
-- anàlisi profunda dels decrets d'alcaldia amb el model propi de RunPod.

ALTER TABLE "MunicipiGrup" ADD COLUMN IF NOT EXISTS "propi" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "MunicipiAnalisiProposta" ADD COLUMN IF NOT EXISTS "calculat" JSONB;
CREATE INDEX IF NOT EXISTS "MunicipiAnalisiProposta_espaiId_fase_estat_revisatAt_idx" ON "MunicipiAnalisiProposta"("espaiId", "fase", "estat", "revisatAt");

ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "ia" JSONB;
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "iaEstat" TEXT;
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "iaError" TEXT;
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "iaModel" TEXT;
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "iaAt" TIMESTAMP(3);
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "categoria" TEXT;
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "importTotal" DOUBLE PRECISION;
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "rellevancia" INTEGER;
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "numAlertes" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "MunicipiDecret_espaiId_categoria_idx" ON "MunicipiDecret"("espaiId", "categoria");
CREATE INDEX IF NOT EXISTS "MunicipiDecret_espaiId_iaEstat_idx" ON "MunicipiDecret"("espaiId", "iaEstat");
