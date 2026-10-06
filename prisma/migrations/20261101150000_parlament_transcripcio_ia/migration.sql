-- Mòdul Parlament: transcripció amb IA (WhisperX + diarització a RunPod) dels
-- vídeos del Canal Parlament que el Canal no parteix en intervencions
-- (lib/parlament-transcripcio-ia.ts). Una fila per vídeo. Idempotent.

CREATE TABLE IF NOT EXISTS "ParlamentTranscripcioIa" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "origen" TEXT NOT NULL DEFAULT 'AUTO',
    "disparadaPer" TEXT,
    "progres" INTEGER NOT NULL DEFAULT 0,
    "fase" TEXT,
    "error" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "bloquejatFins" TIMESTAMP(3),
    "audioOrigen" TEXT,
    "audioPath" TEXT,
    "audioFormat" TEXT,
    "audioMida" INTEGER,
    "audioToken" TEXT,
    "audioTokenExpira" TIMESTAMP(3),
    "audioSeg" DOUBLE PRECISION,
    "runpodJobId" TEXT,
    "model" TEXT,
    "transcripcio" JSONB,
    "numSegments" INTEGER,
    "numParlants" INTEGER,
    "atribucio" JSONB,
    "atribucioAt" TIMESTAMP(3),
    "parlantsManual" JSONB,
    "iniciatAt" TIMESTAMP(3),
    "enviatAt" TIMESTAMP(3),
    "completatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentTranscripcioIa_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentTranscripcioIa_videoId_key" ON "ParlamentTranscripcioIa"("videoId");
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentTranscripcioIa_audioToken_key" ON "ParlamentTranscripcioIa"("audioToken");
CREATE INDEX IF NOT EXISTS "ParlamentTranscripcioIa_espaiId_estat_idx" ON "ParlamentTranscripcioIa"("espaiId", "estat");
CREATE INDEX IF NOT EXISTS "ParlamentTranscripcioIa_estat_enviatAt_idx" ON "ParlamentTranscripcioIa"("estat", "enviatAt");

DO $$ BEGIN
  ALTER TABLE "ParlamentTranscripcioIa" ADD CONSTRAINT "ParlamentTranscripcioIa_espaiId_fkey"
    FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "ParlamentTranscripcioIa" ADD CONSTRAINT "ParlamentTranscripcioIa_videoId_fkey"
    FOREIGN KEY ("videoId") REFERENCES "ParlamentSessioVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
