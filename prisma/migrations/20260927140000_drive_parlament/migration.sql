-- Drive: capa parlamentària — vincles suggerits per referències (tram/BOPC),
-- metadades de tràmit (DriveTramit), plantilles (DriveNode.esPlantilla) i
-- comptador atòmic de numeració (ComptadorDocument). Idempotent.

-- Vincles suggerits
ALTER TABLE "DriveEnllac" ADD COLUMN IF NOT EXISTS "suggerit" BOOLEAN NOT NULL DEFAULT false;

-- Plantilles
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "esPlantilla" BOOLEAN NOT NULL DEFAULT false;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "DriveTramitTipus" AS ENUM ('MOCIO', 'PREGUNTA', 'ESMENA', 'PROPOSTA_RESOLUCIO', 'PNL', 'SOLLICITUD_COMPAREIXENCA', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DriveTramitEstat" AS ENUM ('ESBORRANY', 'REVISIO_GRUP', 'APROVAT_GRUP', 'REGISTRAT', 'TRAMITAT', 'RETIRAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveTramit" (
    "nodeId" TEXT NOT NULL,
    "tipus" "DriveTramitTipus" NOT NULL,
    "estat" "DriveTramitEstat" NOT NULL DEFAULT 'ESBORRANY',
    "numRegistre" TEXT,
    "dataRegistre" TIMESTAMP(3),
    "numTram" TEXT,
    "bopc" TEXT,
    "legislatura" TEXT,
    "comissioId" TEXT,
    "diputatCodi" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveTramit_pkey" PRIMARY KEY ("nodeId")
);

CREATE TABLE IF NOT EXISTS "ComptadorDocument" (
    "tipus" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "ultim" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ComptadorDocument_pkey" PRIMARY KEY ("tipus","legislatura")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveTramit_estat_idx" ON "DriveTramit"("estat");
CREATE INDEX IF NOT EXISTS "DriveTramit_numTram_idx" ON "DriveTramit"("numTram");
CREATE INDEX IF NOT EXISTS "DriveTramit_comissioId_idx" ON "DriveTramit"("comissioId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveTramit" ADD CONSTRAINT "DriveTramit_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DriveTramit" ADD CONSTRAINT "DriveTramit_comissioId_fkey" FOREIGN KEY ("comissioId") REFERENCES "Comissio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
