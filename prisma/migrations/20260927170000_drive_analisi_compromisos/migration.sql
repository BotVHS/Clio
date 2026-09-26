-- Drive: anàlisi de compromisos i coherència (lib/drive-compromisos.ts). Idempotent.

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "DriveAnalisiCompromisosEstat" AS ENUM ('PENDENT', 'FET', 'ERROR');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveAnalisiCompromisos" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "sha256OrUpdatedAt" TEXT NOT NULL,
    "estat" "DriveAnalisiCompromisosEstat" NOT NULL DEFAULT 'PENDENT',
    "resultat" JSONB,
    "error" TEXT,
    "model" TEXT,
    "solicitantId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveAnalisiCompromisos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveAnalisiCompromisos_nodeId_updatedAt_idx" ON "DriveAnalisiCompromisos"("nodeId", "updatedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DriveAnalisiCompromisos_nodeId_sha256OrUpdatedAt_key" ON "DriveAnalisiCompromisos"("nodeId", "sha256OrUpdatedAt");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveAnalisiCompromisos" ADD CONSTRAINT "DriveAnalisiCompromisos_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
