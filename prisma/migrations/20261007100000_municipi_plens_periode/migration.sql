-- Plens: període (mes/any) al qual correspon el ple, descripció i arxiu de transcripcions anteriors.

ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "periodeAny" INTEGER;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "periodeMes" INTEGER;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "descripcio" TEXT;

CREATE TABLE IF NOT EXISTS "MunicipiPleArxiu" (
    "id" TEXT NOT NULL,
    "pleId" TEXT NOT NULL,
    "transcripcio" JSONB NOT NULL,
    "parlants" JSONB,
    "parlantsRegidors" JSONB,
    "segmentsRegidors" JSONB,
    "motiu" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiPleArxiu_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPleArxiu_pleId_createdAt_idx" ON "MunicipiPleArxiu"("pleId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "MunicipiPleArxiu" ADD CONSTRAINT "MunicipiPleArxiu_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Canvis al consistori: relleus d'acta i historial de grups (no adscrits).
ALTER TABLE "MunicipiRegidor" ADD COLUMN IF NOT EXISTS "noAdscrit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MunicipiRegidor" ADD COLUMN IF NOT EXISTS "dataAlta" TIMESTAMP(3);
ALTER TABLE "MunicipiRegidor" ADD COLUMN IF NOT EXISTS "dataBaixa" TIMESTAMP(3);
ALTER TABLE "MunicipiRegidor" ADD COLUMN IF NOT EXISTS "motiuBaixa" TEXT;
ALTER TABLE "MunicipiRegidor" ADD COLUMN IF NOT EXISTS "substitueixId" TEXT;
CREATE INDEX IF NOT EXISTS "MunicipiRegidor_substitueixId_idx" ON "MunicipiRegidor"("substitueixId");

CREATE TABLE IF NOT EXISTS "MunicipiRegidorAdscripcio" (
    "id" TEXT NOT NULL,
    "regidorId" TEXT NOT NULL,
    "grupId" TEXT,
    "tipus" TEXT NOT NULL DEFAULT 'GRUP',
    "desde" TIMESTAMP(3),
    "fins" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiRegidorAdscripcio_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiRegidorAdscripcio_regidorId_idx" ON "MunicipiRegidorAdscripcio"("regidorId");

DO $$ BEGIN
  ALTER TABLE "MunicipiRegidor" ADD CONSTRAINT "MunicipiRegidor_substitueixId_fkey" FOREIGN KEY ("substitueixId") REFERENCES "MunicipiRegidor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiRegidorAdscripcio" ADD CONSTRAINT "MunicipiRegidorAdscripcio_regidorId_fkey" FOREIGN KEY ("regidorId") REFERENCES "MunicipiRegidor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiRegidorAdscripcio" ADD CONSTRAINT "MunicipiRegidorAdscripcio_grupId_fkey" FOREIGN KEY ("grupId") REFERENCES "MunicipiGrup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
