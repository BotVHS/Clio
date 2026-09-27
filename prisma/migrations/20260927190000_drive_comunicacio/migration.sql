-- Drive: eines de comunicació (retalls de premsa → Drive, argumentaris i
-- adaptacions per canal). Idempotent. El valor d'enum nou (ADD VALUE) no es fa
-- servir dins d'aquesta migració.

ALTER TYPE "DriveEnllacTipus" ADD VALUE IF NOT EXISTS 'NOTICIA';

DO $$ BEGIN
  CREATE TYPE "DriveAdaptacioCanal" AS ENUM ('X', 'INSTAGRAM', 'WHATSAPP', 'TELEGRAM', 'NOTA_BREU');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "DriveAdaptacio" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "canal" "DriveAdaptacioCanal" NOT NULL,
    "text" TEXT NOT NULL,
    "editatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveAdaptacio_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DriveAdaptacio_nodeId_canal_key" ON "DriveAdaptacio"("nodeId", "canal");
CREATE INDEX IF NOT EXISTS "DriveAdaptacio_editatPerId_idx" ON "DriveAdaptacio"("editatPerId");

DO $$ BEGIN
  ALTER TABLE "DriveAdaptacio" ADD CONSTRAINT "DriveAdaptacio_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DriveAdaptacio" ADD CONSTRAINT "DriveAdaptacio_editatPerId_fkey"
    FOREIGN KEY ("editatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
