-- Drive: bloqueig d'edició al navegador (qui edita un document i fins quan).
-- Idempotent (IF NOT EXISTS / duplicate_object): la taula DriveNode es va crear
-- fora de les migracions, així que no es pot donar per fet l'estat exacte.

ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "bloquejatPerId" TEXT;
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "bloquejatFins" TIMESTAMP(3);

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "DriveNode" ADD CONSTRAINT "DriveNode_bloquejatPerId_fkey" FOREIGN KEY ("bloquejatPerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
