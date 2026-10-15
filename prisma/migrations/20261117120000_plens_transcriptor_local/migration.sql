-- Plens municipals: transcripció en un servidor propi amb GPU (API compatible
-- amb RunPod, p. ex. via Cloudflare Tunnel) a més de RunPod. Preferència per
-- municipi i transcriptor de cada feina. Idempotent.

ALTER TABLE "EspaiMunicipal" ADD COLUMN IF NOT EXISTS "transcriptorPlens" TEXT NOT NULL DEFAULT 'AUTO';
ALTER TABLE "MunicipiPle" ADD COLUMN IF NOT EXISTS "transcriptor" TEXT;
