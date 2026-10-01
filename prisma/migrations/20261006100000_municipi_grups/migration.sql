-- Plens: grups municipals, regidors, assignació de parlants i anàlisi amb IA (futur).

ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "parlantsRegidors" JSONB;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "segmentsRegidors" JSONB;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "analisi" JSONB;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "analisiAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "MunicipiGrup" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "sigles" TEXT,
    "color" TEXT NOT NULL DEFAULT '#64748b',
    "govern" BOOLEAN NOT NULL DEFAULT false,
    "descripcio" TEXT,
    "web" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiGrup_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiGrup_espaiId_idx" ON "MunicipiGrup"("espaiId");

CREATE TABLE IF NOT EXISTS "MunicipiRegidor" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "grupId" TEXT,
    "nom" TEXT NOT NULL,
    "rol" TEXT NOT NULL DEFAULT 'REGIDOR',
    "carrec" TEXT,
    "portaveu" BOOLEAN NOT NULL DEFAULT false,
    "delegacions" TEXT,
    "foto" TEXT,
    "email" TEXT,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiRegidor_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiRegidor_espaiId_idx" ON "MunicipiRegidor"("espaiId");
CREATE INDEX IF NOT EXISTS "MunicipiRegidor_grupId_idx" ON "MunicipiRegidor"("grupId");

DO $$ BEGIN
  ALTER TABLE "MunicipiGrup" ADD CONSTRAINT "MunicipiGrup_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiRegidor" ADD CONSTRAINT "MunicipiRegidor_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiRegidor" ADD CONSTRAINT "MunicipiRegidor_grupId_fkey" FOREIGN KEY ("grupId") REFERENCES "MunicipiGrup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
