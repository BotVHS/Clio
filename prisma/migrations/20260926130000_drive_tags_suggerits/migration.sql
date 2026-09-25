-- Drive: suggeriments IA d'etiquetes (tagsSuggerits) i de carpeta (carpetaSuggeridaId).
-- Idempotent (IF NOT EXISTS): la taula DriveNode es va crear fora de les
-- migracions (migrate.sql / db push), així que no es pot donar per fet l'estat exacte.
-- carpetaSuggeridaId no té FK: si la carpeta s'elimina, el suggeriment es
-- descarta en validar-ne l'accés (lib/drive-access).

-- AlterTable
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "tagsSuggerits" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "carpetaSuggeridaId" TEXT;
