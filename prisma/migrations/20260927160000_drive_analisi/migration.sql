-- Cache d'anàlisis IA del Drive (p. ex. explicació de canvis entre versions).
-- Idempotent.
CREATE TABLE IF NOT EXISTS "DriveAnalisi" (
    "id" TEXT NOT NULL,
    "tipus" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "resultat" JSONB NOT NULL,
    "model" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveAnalisi_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DriveAnalisi_clau_key" ON "DriveAnalisi"("clau");
CREATE INDEX IF NOT EXISTS "DriveAnalisi_tipus_createdAt_idx" ON "DriveAnalisi"("tipus", "createdAt");
