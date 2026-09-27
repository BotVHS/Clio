-- Governança d'equips al Drive: rols dins dels grups i lectures obligatòries.
-- Idempotent. El valor d'enum nou (LECTURA) no es fa servir dins d'aquesta
-- migració (vegeu la nota a 20260926140000_drive_file_requests).

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'LECTURA';

-- Rols de grup
DO $$ BEGIN
  CREATE TYPE "RolGrup" AS ENUM ('MEMBRE', 'ADMIN_GRUP', 'TECNIC', 'PORTAVEU', 'SECRETARIA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "GrupMembre" ADD COLUMN IF NOT EXISTS "rol" "RolGrup" NOT NULL DEFAULT 'MEMBRE';

-- Lectures obligatòries
CREATE TABLE IF NOT EXISTS "LecturaObligatoria" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "grupId" TEXT,
    "userIds" TEXT[],
    "dataLimit" TIMESTAMP(3),
    "creatPerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LecturaObligatoria_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ConfirmacioLectura" (
    "lecturaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "confirmadaAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ConfirmacioLectura_pkey" PRIMARY KEY ("lecturaId","userId")
);

CREATE INDEX IF NOT EXISTS "LecturaObligatoria_nodeId_idx" ON "LecturaObligatoria"("nodeId");
CREATE INDEX IF NOT EXISTS "ConfirmacioLectura_userId_idx" ON "ConfirmacioLectura"("userId");

DO $$ BEGIN
  ALTER TABLE "LecturaObligatoria" ADD CONSTRAINT "LecturaObligatoria_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "LecturaObligatoria" ADD CONSTRAINT "LecturaObligatoria_grupId_fkey"
    FOREIGN KEY ("grupId") REFERENCES "Grup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "LecturaObligatoria" ADD CONSTRAINT "LecturaObligatoria_creatPerId_fkey"
    FOREIGN KEY ("creatPerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ConfirmacioLectura" ADD CONSTRAINT "ConfirmacioLectura_lecturaId_fkey"
    FOREIGN KEY ("lecturaId") REFERENCES "LecturaObligatoria"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ConfirmacioLectura" ADD CONSTRAINT "ConfirmacioLectura_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
