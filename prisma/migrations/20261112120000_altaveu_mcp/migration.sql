-- Altaveu · MCP: propostes de vídeo fetes per un client MCP (idempotent)
ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "propostaEstat" TEXT;
ALTER TABLE "VideoProjecte" ADD COLUMN IF NOT EXISTS "proposta" JSONB;
CREATE INDEX IF NOT EXISTS "VideoProjecte_propostaEstat_idx" ON "VideoProjecte"("propostaEstat");
