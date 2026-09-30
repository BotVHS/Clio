-- Millores del tauler municipal: historial d'activitat de les targetes (amb
-- avisos d'assignació), targetes arxivades i vincle targeta ↔ decret.

ALTER TABLE "MunicipiMembre" ADD COLUMN IF NOT EXISTS "avisosVistsAt" TIMESTAMP(3);

ALTER TABLE "MunicipiTasca" ADD COLUMN IF NOT EXISTS "arxivadaAt" TIMESTAMP(3);
ALTER TABLE "MunicipiTasca" ADD COLUMN IF NOT EXISTS "decretId" TEXT;
CREATE INDEX IF NOT EXISTS "MunicipiTasca_decretId_idx" ON "MunicipiTasca"("decretId");

CREATE TABLE IF NOT EXISTS "MunicipiTascaActivitat" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "tascaId" TEXT NOT NULL,
    "actorId" TEXT,
    "tipus" TEXT NOT NULL,
    "dades" JSONB,
    "usuariId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiTascaActivitat_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiTascaActivitat_tascaId_createdAt_idx" ON "MunicipiTascaActivitat"("tascaId", "createdAt");
CREATE INDEX IF NOT EXISTS "MunicipiTascaActivitat_espaiId_usuariId_createdAt_idx" ON "MunicipiTascaActivitat"("espaiId", "usuariId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "MunicipiTasca" ADD CONSTRAINT "MunicipiTasca_decretId_fkey" FOREIGN KEY ("decretId") REFERENCES "MunicipiDecret"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaActivitat" ADD CONSTRAINT "MunicipiTascaActivitat_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaActivitat" ADD CONSTRAINT "MunicipiTascaActivitat_tascaId_fkey" FOREIGN KEY ("tascaId") REFERENCES "MunicipiTasca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaActivitat" ADD CONSTRAINT "MunicipiTascaActivitat_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiTascaActivitat" ADD CONSTRAINT "MunicipiTascaActivitat_usuariId_fkey" FOREIGN KEY ("usuariId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
