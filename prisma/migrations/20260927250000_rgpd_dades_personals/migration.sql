-- RGPD: dades personals detectades als nodes del Drive + sol·licituds d'exercici de drets.
-- Idempotent: es pot executar diverses vegades.

ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "dadesPersonals" JSONB;

DO $$ BEGIN
  CREATE TYPE "SollicitudRgpdTipus" AS ENUM ('ACCES', 'SUPRESSIO', 'RECTIFICACIO');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "SollicitudRgpdEstat" AS ENUM ('PENDENT', 'EN_CURS', 'COMPLETADA', 'DENEGADA');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "SollicitudRgpd" (
    "id" TEXT NOT NULL,
    "tipus" "SollicitudRgpdTipus" NOT NULL,
    "subjecte" JSONB NOT NULL,
    "estat" "SollicitudRgpdEstat" NOT NULL DEFAULT 'PENDENT',
    "termini" TIMESTAMP(3) NOT NULL,
    "resultat" JSONB,
    "notes" TEXT,
    "creatPerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SollicitudRgpd_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SollicitudRgpd_estat_termini_idx" ON "SollicitudRgpd"("estat", "termini");
CREATE INDEX IF NOT EXISTS "SollicitudRgpd_createdAt_idx" ON "SollicitudRgpd"("createdAt" DESC);
