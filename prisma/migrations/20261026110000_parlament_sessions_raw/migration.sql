-- Mòdul Parlament: registre font complet (raw) a òrgans, membres, sessions, punts,
-- acords, vídeos, intervencions, intervencions del Govern i torns de transcripció.
-- Idempotent (es pot tornar a executar).

ALTER TABLE "ParlamentOrgan" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentOrganMembre" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentSessio" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentPuntOrdre" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentAcordSessio" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentIntervencioVideo" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentIntervencioGovern" ADD COLUMN IF NOT EXISTS "raw" JSONB;
ALTER TABLE "ParlamentTornTranscripcio" ADD COLUMN IF NOT EXISTS "raw" JSONB;
