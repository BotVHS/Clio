-- Fitxa del regidor: documents adjunts (currículum, notícies...) i anàlisis de perfil amb IA.

CREATE TABLE IF NOT EXISTS "MunicipiRegidorDocument" (
    "id" TEXT NOT NULL,
    "regidorId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "tipus" TEXT NOT NULL DEFAULT 'ALTRE',
    "nom" TEXT NOT NULL,
    "url" TEXT,
    "mimeType" TEXT,
    "mida" INTEGER,
    "path" TEXT,
    "text" TEXT,
    "caracters" INTEGER NOT NULL DEFAULT 0,
    "data" TIMESTAMP(3),
    "notes" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiRegidorDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiRegidorDocument_regidorId_createdAt_idx" ON "MunicipiRegidorDocument"("regidorId", "createdAt");
CREATE INDEX IF NOT EXISTS "MunicipiRegidorDocument_espaiId_idx" ON "MunicipiRegidorDocument"("espaiId");
DO $$ BEGIN
  ALTER TABLE "MunicipiRegidorDocument" ADD CONSTRAINT "MunicipiRegidorDocument_regidorId_fkey" FOREIGN KEY ("regidorId") REFERENCES "MunicipiRegidor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "MunicipiRegidorPerfil" (
    "id" TEXT NOT NULL,
    "regidorId" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "contingut" JSONB,
    "error" TEXT,
    "model" TEXT,
    "fonts" JSONB,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completatAt" TIMESTAMP(3),
    CONSTRAINT "MunicipiRegidorPerfil_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MunicipiRegidorPerfil_regidorId_createdAt_idx" ON "MunicipiRegidorPerfil"("regidorId", "createdAt");
CREATE INDEX IF NOT EXISTS "MunicipiRegidorPerfil_espaiId_estat_idx" ON "MunicipiRegidorPerfil"("espaiId", "estat");
DO $$ BEGIN
  ALTER TABLE "MunicipiRegidorPerfil" ADD CONSTRAINT "MunicipiRegidorPerfil_regidorId_fkey" FOREIGN KEY ("regidorId") REFERENCES "MunicipiRegidor"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
