-- Mòdul Parlament: càrrega de l'històric resumible per font (cursors), fonts
-- d'origen i número SIAP de cada sessió, i estat per fase de la càrrega
-- (acords, ordre del dia, torns, transcripcions). Idempotent.

ALTER TABLE "ParlamentSessio" ADD COLUMN IF NOT EXISTS "fonts" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ParlamentSessio" ADD COLUMN IF NOT EXISTS "siapNum" TEXT;
ALTER TABLE "ParlamentSessio" ADD COLUMN IF NOT EXISTS "syncInfo" JSONB;
CREATE INDEX IF NOT EXISTS "ParlamentSessio_espaiId_legislatura_organCodi_siapNum_idx" ON "ParlamentSessio"("espaiId", "legislatura", "organCodi", "siapNum");

CREATE TABLE IF NOT EXISTS "ParlamentSyncCursor" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "font" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "cursor" JSONB,
    "complet" BOOLEAN NOT NULL DEFAULT false,
    "pendents" INTEGER,
    "total" INTEGER,
    "okAt" TIMESTAMP(3),
    "error" TEXT,
    "errorAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ParlamentSyncCursor_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentSyncCursor_espaiId_font_clau_legislatura_key" ON "ParlamentSyncCursor"("espaiId", "font", "clau", "legislatura");
CREATE INDEX IF NOT EXISTS "ParlamentSyncCursor_espaiId_font_idx" ON "ParlamentSyncCursor"("espaiId", "font");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ParlamentSyncCursor_espaiId_fkey') THEN
    ALTER TABLE "ParlamentSyncCursor" ADD CONSTRAINT "ParlamentSyncCursor_espaiId_fkey"
      FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Contingut de les iniciatives (extracte i cos del text presentat al BOPC, resposta del Govern)
ALTER TABLE "ParlamentIniciativa" ADD COLUMN IF NOT EXISTS "extracte" TEXT;
ALTER TABLE "ParlamentIniciativa" ADD COLUMN IF NOT EXISTS "cos" TEXT;
ALTER TABLE "ParlamentIniciativa" ADD COLUMN IF NOT EXISTS "teResposta" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ParlamentIniciativa" ADD COLUMN IF NOT EXISTS "contingutAt" TIMESTAMP(3);
