-- Organigrama: enllaç públic de només lectura amb caducitat.
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "shareToken" TEXT;
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "shareExpiresAt" TIMESTAMP(3);
ALTER TABLE "Organigrama" ADD COLUMN IF NOT EXISTS "shareOcultaDades" BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX IF NOT EXISTS "Organigrama_shareToken_key" ON "Organigrama"("shareToken");
