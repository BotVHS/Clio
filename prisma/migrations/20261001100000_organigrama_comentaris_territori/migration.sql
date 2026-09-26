-- Organigrama: restricció d'edició per territori i comentaris ancorats a node.
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "restringitTerritori" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "OrganigramaComentari" (
    "id" TEXT NOT NULL,
    "organigramaId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrganigramaComentari_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "OrganigramaComentari_organigramaId_nodeId_idx" ON "OrganigramaComentari"("organigramaId", "nodeId");

DO $$ BEGIN
  ALTER TABLE "OrganigramaComentari" ADD CONSTRAINT "OrganigramaComentari_organigramaId_fkey" FOREIGN KEY ("organigramaId") REFERENCES "Organigrama"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "OrganigramaComentari" ADD CONSTRAINT "OrganigramaComentari_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
