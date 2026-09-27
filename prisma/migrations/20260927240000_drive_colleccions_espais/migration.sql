-- Drive: col·leccions intel·ligents (cerques desades dinàmiques) i espais de
-- treball per comissió/campanya (carpeta arrel + tauler).
-- Idempotent: es pot tornar a aplicar sense errors.

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveColleccio" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "icona" TEXT,
    "color" TEXT,
    "regles" JSONB NOT NULL,
    "compartida" BOOLEAN NOT NULL DEFAULT false,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveColleccio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveEspai" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "color" TEXT,
    "arrelId" TEXT NOT NULL,
    "comissioId" TEXT,
    "grupId" TEXT,
    "dataInici" TIMESTAMP(3),
    "dataFi" TIMESTAMP(3),
    "creatPerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveEspai_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveColleccio_ownerId_ordre_idx" ON "DriveColleccio"("ownerId", "ordre");
CREATE INDEX IF NOT EXISTS "DriveColleccio_compartida_idx" ON "DriveColleccio"("compartida");
CREATE UNIQUE INDEX IF NOT EXISTS "DriveEspai_arrelId_key" ON "DriveEspai"("arrelId");
CREATE INDEX IF NOT EXISTS "DriveEspai_comissioId_idx" ON "DriveEspai"("comissioId");
CREATE INDEX IF NOT EXISTS "DriveEspai_grupId_idx" ON "DriveEspai"("grupId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveColleccio" ADD CONSTRAINT "DriveColleccio_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "DriveEspai" ADD CONSTRAINT "DriveEspai_arrelId_fkey" FOREIGN KEY ("arrelId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "DriveEspai" ADD CONSTRAINT "DriveEspai_comissioId_fkey" FOREIGN KEY ("comissioId") REFERENCES "Comissio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "DriveEspai" ADD CONSTRAINT "DriveEspai_grupId_fkey" FOREIGN KEY ("grupId") REFERENCES "Grup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "DriveEspai" ADD CONSTRAINT "DriveEspai_creatPerId_fkey" FOREIGN KEY ("creatPerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
