-- Mòdul Parlament: dades del visor de sessions (Ple): punts de l'ordre del dia
-- dins de cada vídeo del Canal Parlament i torns de paraula de la transcripció
-- o del DSPC. Idempotent (es pot tornar a executar).

ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "puntsVideo" JSONB;

CREATE TABLE IF NOT EXISTS "ParlamentTornTranscripcio" (
    "id" TEXT NOT NULL,
    "sessioId" TEXT NOT NULL,
    "font" TEXT NOT NULL,
    "document" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "orador" TEXT NOT NULL,
    "nom" TEXT,
    "carrec" TEXT,
    "diputatCodi" TEXT,
    "text" TEXT NOT NULL,
    "pagina" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParlamentTornTranscripcio_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ParlamentTornTranscripcio_sessioId_ordre_idx" ON "ParlamentTornTranscripcio"("sessioId", "ordre");

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentTornTranscripcio_sessioId_document_ordre_key" ON "ParlamentTornTranscripcio"("sessioId", "document", "ordre");

DO $$ BEGIN
  ALTER TABLE "ParlamentTornTranscripcio" ADD CONSTRAINT "ParlamentTornTranscripcio_sessioId_fkey" FOREIGN KEY ("sessioId") REFERENCES "ParlamentSessio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Torna a processar els documents de les sessions del Ple (ara també se'n desen els torns)
UPDATE "ParlamentSessio" SET "votacionsAt" = NULL WHERE "organCodi" = '46';
