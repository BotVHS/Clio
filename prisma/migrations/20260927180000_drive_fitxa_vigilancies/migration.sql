-- Drive: fitxa IA dels documents (entitats + coincidències amb Clio) i
-- vigilàncies (consultes semàntiques guardades que avisen dels fitxers nous).
-- Idempotent. Els valors d'enum nous (ADD VALUE) no es fan servir dins
-- d'aquesta migració (vegeu la nota a 20260926140000_drive_file_requests).

ALTER TYPE "DriveEnllacTipus" ADD VALUE IF NOT EXISTS 'MUNICIPI';
ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'DRIVE_VIGILANCIA';

-- Fitxa IA
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "fitxaIA" JSONB;

-- Vigilàncies
CREATE TABLE IF NOT EXISTS "DriveVigilancia" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "consulta" TEXT NOT NULL,
    "embedding" JSONB NOT NULL,
    "filtres" JSONB,
    "llindar" DOUBLE PRECISION NOT NULL DEFAULT 0.78,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimaCoincidenciaAt" TIMESTAMP(3),

    CONSTRAINT "DriveVigilancia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DriveVigilanciaCoincidencia" (
    "vigilanciaId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveVigilanciaCoincidencia_pkey" PRIMARY KEY ("vigilanciaId","nodeId")
);

CREATE INDEX IF NOT EXISTS "DriveVigilancia_userId_idx" ON "DriveVigilancia"("userId");
CREATE INDEX IF NOT EXISTS "DriveVigilancia_actiu_idx" ON "DriveVigilancia"("actiu");
CREATE INDEX IF NOT EXISTS "DriveVigilanciaCoincidencia_nodeId_idx" ON "DriveVigilanciaCoincidencia"("nodeId");

DO $$ BEGIN
  ALTER TABLE "DriveVigilancia" ADD CONSTRAINT "DriveVigilancia_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DriveVigilanciaCoincidencia" ADD CONSTRAINT "DriveVigilanciaCoincidencia_vigilanciaId_fkey"
    FOREIGN KEY ("vigilanciaId") REFERENCES "DriveVigilancia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DriveVigilanciaCoincidencia" ADD CONSTRAINT "DriveVigilanciaCoincidencia_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
