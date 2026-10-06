-- Mòdul Parlament: d'on surt el text partit per torns de cada sessió (DSPC,
-- definitiu, o TRANSCRIPCIO_BRUT, provisional «pendent de verificació»). Quan
-- arriba el DSPC d'una sessió amb text provisional, la sync el torna a partir i
-- substitueix els torns conservant-ne els id. Idempotent.

ALTER TABLE "ParlamentSessio" ADD COLUMN IF NOT EXISTS "tornsFont" TEXT;

UPDATE "ParlamentSessio" s SET "tornsFont" = CASE t."font" WHEN 'DSPC' THEN 'DSPC' ELSE 'TRANSCRIPCIO_BRUT' END
FROM (SELECT DISTINCT ON ("sessioId") "sessioId", "font" FROM "ParlamentTornTranscripcio" ORDER BY "sessioId", "font") t
WHERE t."sessioId" = s."id" AND s."tornsFont" IS NULL;
