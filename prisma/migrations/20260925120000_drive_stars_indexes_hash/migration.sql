-- Drive: estrelles per usuari (DriveStar), índexs compostos i hash SHA-256 del contingut.
-- Idempotent (IF [NOT] EXISTS): la taula DriveNode es va crear fora de les
-- migracions (migrate.sql / db push), així que no es pot donar per fet l'estat exacte.

-- Columnes que fan servir els índexs nous (ja existeixen a producció: no-op).
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "esCompartit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "estelat" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "eliminat" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "eliminatAt" TIMESTAMP(3);

-- ─── DriveStar ────────────────────────────────────────────────────────────────

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveStar" (
    "userId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveStar_pkey" PRIMARY KEY ("userId","nodeId")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveStar_nodeId_idx" ON "DriveStar"("nodeId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveStar" ADD CONSTRAINT "DriveStar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveStar" ADD CONSTRAINT "DriveStar_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Migració de dades: l'antiga estrella global passa a ser l'estrella del
-- propietari del node. Els nodes sense propietari (Espai Comú) no es migren:
-- no se sap qui els havia marcat. La columna "estelat" es conserva (deprecada).
INSERT INTO "DriveStar" ("userId", "nodeId", "createdAt")
SELECT n."ownerId", n."id", CURRENT_TIMESTAMP
FROM "DriveNode" n
JOIN "User" u ON u."id" = n."ownerId"
WHERE n."estelat" = true
  AND n."ownerId" IS NOT NULL
ON CONFLICT ("userId", "nodeId") DO NOTHING;

-- ─── Hash del contingut ───────────────────────────────────────────────────────

-- AlterTable
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "sha256" VARCHAR(64);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveNode_sha256_idx" ON "DriveNode"("sha256");

-- Si canvia el fitxer físic (desar contingut, restaurar versió...) sense
-- actualitzar alhora el hash, el hash guardat deixa de ser vàlid: es buida
-- perquè /api/drive/check-hash el torni a calcular (backfill oportunista).
CREATE OR REPLACE FUNCTION "DriveNode_invalidate_sha256"() RETURNS trigger AS $$
BEGIN
  IF NEW."rutaFisica" IS DISTINCT FROM OLD."rutaFisica"
     AND NEW."sha256" IS NOT DISTINCT FROM OLD."sha256" THEN
    NEW."sha256" := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "DriveNode_invalidate_sha256_trg" ON "DriveNode";
CREATE TRIGGER "DriveNode_invalidate_sha256_trg"
  BEFORE UPDATE ON "DriveNode"
  FOR EACH ROW EXECUTE FUNCTION "DriveNode_invalidate_sha256"();

-- ─── Índexs de DriveNode ──────────────────────────────────────────────────────

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveNode_parentId_eliminat_idx" ON "DriveNode"("parentId", "eliminat");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveNode_ownerId_eliminat_eliminatAt_idx" ON "DriveNode"("ownerId", "eliminat", "eliminatAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveNode_esCompartit_parentId_eliminat_idx" ON "DriveNode"("esCompartit", "parentId", "eliminat");

-- DropIndex: coberts pel prefix esquerre dels índexs compostos
-- ([ownerId] per [ownerId, parentId] i [ownerId, eliminat, eliminatAt];
-- [parentId] per [parentId, eliminat]; [esCompartit] per [esCompartit, parentId, eliminat]).
DROP INDEX IF EXISTS "DriveNode_ownerId_idx";
DROP INDEX IF EXISTS "DriveNode_parentId_idx";
DROP INDEX IF EXISTS "DriveNode_esCompartit_idx";

-- DropIndex: "estelat" ja no es consulta (substituït per DriveStar)
DROP INDEX IF EXISTS "DriveNode_estelat_idx";
