-- Plens municipals: transcripció de vídeos de YouTube (Whisper + diarització a RunPod).

CREATE TABLE IF NOT EXISTS "MunicipiPle" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "autorId" TEXT,
    "youtubeUrl" TEXT NOT NULL,
    "youtubeId" TEXT NOT NULL,
    "titol" TEXT,
    "canal" TEXT,
    "dataPle" TIMESTAMP(3),
    "duradaSegons" INTEGER,
    "miniatura" TEXT,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "fase" TEXT,
    "error" TEXT,
    "loteId" TEXT,
    "intents" INTEGER NOT NULL DEFAULT 0,
    "audioPath" TEXT,
    "audioFormat" TEXT,
    "audioMida" INTEGER,
    "audioToken" TEXT,
    "audioTokenExpira" TIMESTAMP(3),
    "runpodJobId" TEXT,
    "transcripcio" JSONB,
    "parlants" JSONB,
    "numParlants" INTEGER,
    "numSegments" INTEGER,
    "iniciatAt" TIMESTAMP(3),
    "completatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiPle_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiPle_audioToken_key" ON "MunicipiPle"("audioToken");
CREATE UNIQUE INDEX IF NOT EXISTS "MunicipiPle_espaiId_youtubeId_key" ON "MunicipiPle"("espaiId", "youtubeId");
CREATE INDEX IF NOT EXISTS "MunicipiPle_espaiId_createdAt_idx" ON "MunicipiPle"("espaiId", "createdAt");
CREATE INDEX IF NOT EXISTS "MunicipiPle_estat_idx" ON "MunicipiPle"("estat");

DO $$ BEGIN
  ALTER TABLE "MunicipiPle" ADD CONSTRAINT "MunicipiPle_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "MunicipiPle" ADD CONSTRAINT "MunicipiPle_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
