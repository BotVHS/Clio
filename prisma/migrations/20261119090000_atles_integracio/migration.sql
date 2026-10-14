-- Atles ↔ Organigrama: vincle d'un organigrama amb un òrgan o un àmbit de l'Atles
-- (lib/atles-organigrama.ts). Additiva i idempotent.

ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "atlesAbast" TEXT;
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "atlesAmbitId" TEXT;
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "atlesOrganId" TEXT;
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "atlesNivell" TEXT;
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "atlesHash" TEXT;
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "atlesSincronitzatAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Organigrama_atlesAmbitId_idx" ON "Organigrama"("atlesAmbitId");
CREATE INDEX IF NOT EXISTS "Organigrama_atlesOrganId_idx" ON "Organigrama"("atlesOrganId");

-- Organigrames generats abans des d'un òrgan (AtlesOrgan.organigramaId): queden vinculats.
UPDATE "Organigrama" o SET "atlesAbast" = 'ORGAN', "atlesOrganId" = a."id", "atlesAmbitId" = a."ambitId"
FROM "AtlesOrgan" a
WHERE a."organigramaId" = o."id" AND o."atlesAbast" IS NULL;
