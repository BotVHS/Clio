-- Mòdul Parlament: permisos v2 (accions, àmbits, diversos rols per membre,
-- excepcions per membre, vigència temporal i suspensió). Idempotent.
-- Els permisos antics dels rols ({ clau: NONE|VIEW|EDIT }) NO es reescriuen:
-- es normalitzen en llegir (lib/parlament-permisos-motor.ts).

-- ParlamentRol
ALTER TABLE "ParlamentRol" ADD COLUMN IF NOT EXISTS "prioritat" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ParlamentRol" ADD COLUMN IF NOT EXISTS "color" TEXT;
ALTER TABLE "ParlamentRol" ADD COLUMN IF NOT EXISTS "plantilla" TEXT;

-- L'Administrador (sistema) sempre al capdamunt
UPDATE "ParlamentRol" SET "prioritat" = 100 WHERE "sistema" = true AND "prioritat" = 0;

-- ParlamentMembre
ALTER TABLE "ParlamentMembre" ADD COLUMN IF NOT EXISTS "suspes" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ParlamentMembre" ADD COLUMN IF NOT EXISTS "suspesMotiu" TEXT;
ALTER TABLE "ParlamentMembre" ADD COLUMN IF NOT EXISTS "suspesAt" TIMESTAMP(3);
ALTER TABLE "ParlamentMembre" ADD COLUMN IF NOT EXISTS "validDesde" TIMESTAMP(3);
ALTER TABLE "ParlamentMembre" ADD COLUMN IF NOT EXISTS "validFins" TIMESTAMP(3);
ALTER TABLE "ParlamentMembre" ADD COLUMN IF NOT EXISTS "ambit" JSONB;

-- ParlamentMembreRol
CREATE TABLE IF NOT EXISTS "ParlamentMembreRol" (
    "id" TEXT NOT NULL,
    "membreId" TEXT NOT NULL,
    "rolId" TEXT NOT NULL,
    "ambit" JSONB,
    "validDesde" TIMESTAMP(3),
    "validFins" TIMESTAMP(3),
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentMembreRol_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentMembreRol_membreId_rolId_key" ON "ParlamentMembreRol"("membreId", "rolId");
CREATE INDEX IF NOT EXISTS "ParlamentMembreRol_rolId_idx" ON "ParlamentMembreRol"("rolId");
DO $$ BEGIN
  ALTER TABLE "ParlamentMembreRol" ADD CONSTRAINT "ParlamentMembreRol_membreId_fkey" FOREIGN KEY ("membreId") REFERENCES "ParlamentMembre"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ParlamentMembreRol" ADD CONSTRAINT "ParlamentMembreRol_rolId_fkey" FOREIGN KEY ("rolId") REFERENCES "ParlamentRol"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- El rol actual de cada membre passa a ser la seva primera assignació
INSERT INTO "ParlamentMembreRol" ("id", "membreId", "rolId", "createdAt")
SELECT 'pmr_' || md5(m."id" || ':' || m."rolId"), m."id", m."rolId", m."createdAt"
FROM "ParlamentMembre" m
ON CONFLICT ("membreId", "rolId") DO NOTHING;

-- ParlamentPermisOverride
CREATE TABLE IF NOT EXISTS "ParlamentPermisOverride" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "membreId" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "efecte" TEXT NOT NULL,
    "nivell" TEXT,
    "ambit" JSONB,
    "validDesde" TIMESTAMP(3),
    "validFins" TIMESTAMP(3),
    "motiu" TEXT,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentPermisOverride_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ParlamentPermisOverride_membreId_idx" ON "ParlamentPermisOverride"("membreId");
CREATE INDEX IF NOT EXISTS "ParlamentPermisOverride_espaiId_idx" ON "ParlamentPermisOverride"("espaiId");
DO $$ BEGIN
  ALTER TABLE "ParlamentPermisOverride" ADD CONSTRAINT "ParlamentPermisOverride_membreId_fkey" FOREIGN KEY ("membreId") REFERENCES "ParlamentMembre"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
