-- Plens municipals: vídeos d'enllaç directe (mp4, webm, HLS...) a més de YouTube,
-- i còpia local (MP4) del vídeo al Drive, en una carpeta privada per municipi
-- (Plens municipals › municipi › any › mes). Idempotent.

ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "font" TEXT NOT NULL DEFAULT 'YOUTUBE';
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoEstat" TEXT;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoPath" TEXT;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoMida" BIGINT;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoProgres" INTEGER;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoError" TEXT;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoIntents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoAt" TIMESTAMP(3);
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "videoBloquejat" TIMESTAMP(3);
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "driveNodeId" TEXT;

CREATE INDEX IF NOT EXISTS "MunicipiPle_videoEstat_idx" ON "MunicipiPle"("videoEstat");
