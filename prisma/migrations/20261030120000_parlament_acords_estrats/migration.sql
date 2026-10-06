-- Mòdul Parlament: font dels acords de cada sessió (WEB = pàgina «Acords de les
-- sessions», SIAP = resolucions i mocions aprovades del cercador de documents)
-- i estat de la lectura de les intervencions (estrats) de cada vídeo del Canal
-- (intents, error, darrer intent), per reintentar amb espera creixent i tornar a
-- mirar els vídeos que el Canal encara no ha indexat. Idempotent.

ALTER TABLE "ParlamentSessio" ADD COLUMN IF NOT EXISTS "acordsFont" TEXT;
ALTER TABLE "ParlamentSessioVideo" ADD COLUMN IF NOT EXISTS "syncInfo" JSONB;

-- Les sessions que ja tenen acords llegits de la web
UPDATE "ParlamentSessio" s SET "acordsFont" = 'WEB'
WHERE s."acordsFont" IS NULL AND s."acordsAt" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "ParlamentAcordSessio" a WHERE a."sessioId" = s."id");
