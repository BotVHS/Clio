-- Terminis parlamentaris (agenda) amb documents del Drive vinculats i
-- recordatoris (dedup per termini/usuari/finestra). Idempotent.

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'TERMINI';

DO $$ BEGIN
  CREATE TYPE "TerminiTipus" AS ENUM ('ESMENES', 'SESSIO_PLE', 'COMISSIO', 'RESPOSTA_GOVERN', 'PRORROGA', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "TerminiFont" AS ENUM ('MANUAL', 'AUTO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "TerminiRecordatoriTipus" AS ENUM ('H72', 'H24', 'DIA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "TerminiParlamentari" (
    "id" TEXT NOT NULL,
    "tipus" "TerminiTipus" NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT,
    "data" TIMESTAMP(3) NOT NULL,
    "comissioId" TEXT,
    "numTram" TEXT,
    "font" "TerminiFont" NOT NULL DEFAULT 'MANUAL',
    "externalId" TEXT,
    "creatPerId" TEXT,
    "seguidors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TerminiParlamentari_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TerminiDocument" (
    "terminiId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminiDocument_pkey" PRIMARY KEY ("terminiId","nodeId")
);

CREATE TABLE IF NOT EXISTS "TerminiRecordatori" (
    "terminiId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipus" "TerminiRecordatoriTipus" NOT NULL,
    "enviatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TerminiRecordatori_pkey" PRIMARY KEY ("terminiId","userId","tipus")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TerminiParlamentari_externalId_key" ON "TerminiParlamentari"("externalId");
CREATE INDEX IF NOT EXISTS "TerminiParlamentari_data_idx" ON "TerminiParlamentari"("data");
CREATE INDEX IF NOT EXISTS "TerminiParlamentari_comissioId_data_idx" ON "TerminiParlamentari"("comissioId", "data");
CREATE INDEX IF NOT EXISTS "TerminiDocument_nodeId_idx" ON "TerminiDocument"("nodeId");

DO $$ BEGIN
  ALTER TABLE "TerminiParlamentari" ADD CONSTRAINT "TerminiParlamentari_comissioId_fkey"
    FOREIGN KEY ("comissioId") REFERENCES "Comissio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "TerminiParlamentari" ADD CONSTRAINT "TerminiParlamentari_creatPerId_fkey"
    FOREIGN KEY ("creatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "TerminiDocument" ADD CONSTRAINT "TerminiDocument_terminiId_fkey"
    FOREIGN KEY ("terminiId") REFERENCES "TerminiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "TerminiDocument" ADD CONSTRAINT "TerminiDocument_nodeId_fkey"
    FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "TerminiRecordatori" ADD CONSTRAINT "TerminiRecordatori_terminiId_fkey"
    FOREIGN KEY ("terminiId") REFERENCES "TerminiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "TerminiRecordatori" ADD CONSTRAINT "TerminiRecordatori_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
