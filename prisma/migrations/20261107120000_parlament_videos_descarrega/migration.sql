-- Mòdul Parlament: còpia local (MP4) dels vídeos del Canal Parlament al Drive
-- (Espai Comú › Parlament › Plens / Comissions › any › mes). Idempotent.

ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerPath" TEXT;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerMida" BIGINT;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerEstat" TEXT;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerProgres" INTEGER;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerError" TEXT;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerIntents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerAt" TIMESTAMP(3);
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "fitxerBloquejat" TIMESTAMP(3);
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "driveNodeId" TEXT;

CREATE INDEX IF NOT EXISTS "ParlamentSessioVideo_videoId_idx" ON "ParlamentSessioVideo"("videoId");
CREATE INDEX IF NOT EXISTS "ParlamentSessioVideo_espaiId_fitxerEstat_idx" ON "ParlamentSessioVideo"("espaiId", "fitxerEstat");
