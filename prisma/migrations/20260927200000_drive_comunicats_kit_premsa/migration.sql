-- Comunicats de premsa amb embargament + kit de premsa públic amb estadístiques
-- de descàrrega. Idempotent.

DO $$ BEGIN
  CREATE TYPE "DriveComunicatEstat" AS ENUM ('ESBORRANY', 'APROVAT', 'EMBARGAT', 'PUBLICAT', 'RETIRAT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DriveShareDescarregaVia" AS ENUM ('DOWNLOAD', 'ZIP', 'PREVIEW');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'COMUNICAT';

ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "actiuDes" TIMESTAMP(3);
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "kitPremsa" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "demanaMitja" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "DriveComunicat" (
    "nodeId" TEXT NOT NULL,
    "estat" "DriveComunicatEstat" NOT NULL DEFAULT 'ESBORRANY',
    "embargoFins" TIMESTAMP(3),
    "aprovatPerId" TEXT,
    "aprovatAt" TIMESTAMP(3),
    "publicatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveComunicat_pkey" PRIMARY KEY ("nodeId")
);

CREATE TABLE IF NOT EXISTS "DriveShareDescarrega" (
    "id" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "nodeId" TEXT,
    "via" "DriveShareDescarregaVia" NOT NULL,
    "ipHash" TEXT NOT NULL,
    "userAgent" TEXT,
    "mitja" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveShareDescarrega_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DriveComunicat_estat_embargoFins_idx" ON "DriveComunicat"("estat", "embargoFins");
CREATE INDEX IF NOT EXISTS "DriveShareDescarrega_shareId_createdAt_idx" ON "DriveShareDescarrega"("shareId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "DriveComunicat" ADD CONSTRAINT "DriveComunicat_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DriveComunicat" ADD CONSTRAINT "DriveComunicat_aprovatPerId_fkey" FOREIGN KEY ("aprovatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DriveShareDescarrega" ADD CONSTRAINT "DriveShareDescarrega_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "DriveShare"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
