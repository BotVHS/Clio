-- Auditoria per espai municipal: columna desnormalitzada de details.espaiId.
-- No forma part dels camps signats (HMAC): la cadena d'integritat no canvia.
ALTER TABLE "AuditLog" ADD COLUMN IF NOT EXISTS "espaiId" TEXT;

CREATE INDEX IF NOT EXISTS "AuditLog_espaiId_timestamp_idx" ON "AuditLog"("espaiId", "timestamp" DESC);

-- Backfill dels registres anteriors que ja duien l'espai als detalls
UPDATE "AuditLog"
SET "espaiId" = "details"->>'espaiId'
WHERE "espaiId" IS NULL
  AND "details" IS NOT NULL
  AND jsonb_typeof("details") = 'object'
  AND jsonb_typeof("details"->'espaiId') = 'string';

-- Denegacions d'accés amb permís (resourceId = id de l'espai)
UPDATE "AuditLog" a
SET "espaiId" = a."resourceId"
WHERE a."espaiId" IS NULL
  AND a."resource" = 'EspaiMunicipal'
  AND a."resourceId" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "EspaiMunicipal" e WHERE e."id" = a."resourceId");
