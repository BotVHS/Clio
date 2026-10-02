-- Plens: actes i altres documents adjunts a cada ple.

CREATE TABLE IF NOT EXISTS "MunicipiPleDocument" (
    "id" TEXT NOT NULL,
    "pleId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'ACTA',
    "nom" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "mida" INTEGER NOT NULL,
    "path" TEXT NOT NULL,
    "text" TEXT,
    "caracters" INTEGER NOT NULL DEFAULT 0,
    "pagines" INTEGER,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiPleDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiPleDocument_pleId_createdAt_idx" ON "MunicipiPleDocument"("pleId", "createdAt");
CREATE INDEX IF NOT EXISTS "MunicipiPleDocument_espaiId_idx" ON "MunicipiPleDocument"("espaiId");
DO $$ BEGIN
  ALTER TABLE "MunicipiPleDocument" ADD CONSTRAINT "MunicipiPleDocument_pleId_fkey" FOREIGN KEY ("pleId") REFERENCES "MunicipiPle"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
