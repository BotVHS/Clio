-- Altaveu Imatge (docs/imatge/contracte.md §6): projectes d'imatge per capes,
-- tessel·les adreçades pel contingut, versions, exportacions, comentaris,
-- aprovacions i plantilles; ampliació del kit de marca (VideoMarca.imatge).
-- Idempotent: es pot tornar a executar sense errors.

-- AlterTable
ALTER TABLE "VideoMarca" ADD COLUMN IF NOT EXISTS "imatge" JSONB;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeProjecte" (
    "id" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT,
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "visibilitat" TEXT NOT NULL DEFAULT 'PRIVAT',
    "estat" TEXT NOT NULL DEFAULT 'ESBORRANY',
    "origenTipus" TEXT NOT NULL DEFAULT 'MANUAL',
    "origenRef" TEXT,
    "document" JSONB NOT NULL,
    "versioModel" INTEGER NOT NULL DEFAULT 1,
    "revisio" INTEGER NOT NULL DEFAULT 0,
    "documentHash" TEXT,
    "editorId" TEXT,
    "editatAt" TIMESTAMP(3),
    "amplada" INTEGER NOT NULL DEFAULT 1080,
    "alcada" INTEGER NOT NULL DEFAULT 1080,
    "capes" INTEGER NOT NULL DEFAULT 0,
    "artboards" INTEGER NOT NULL DEFAULT 0,
    "midaBytes" BIGINT NOT NULL DEFAULT 0,
    "miniaturaPath" TEXT,
    "marcaId" TEXT,
    "plantillaId" TEXT,
    "aprovatPerId" TEXT,
    "aprovatAt" TIMESTAMP(3),
    "aprovatRevisio" INTEGER,
    "bloqueigUsuariId" TEXT,
    "bloqueigSessio" TEXT,
    "bloqueigFins" TIMESTAMP(3),
    "propostaEstat" TEXT,
    "proposta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImatgeProjecte_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeProjecteMembre" (
    "projecteId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rol" TEXT NOT NULL DEFAULT 'EDITOR',
    "afegitPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImatgeProjecteMembre_pkey" PRIMARY KEY ("projecteId","userId")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeProjecteRecurs" (
    "projecteId" TEXT NOT NULL,
    "recursId" TEXT NOT NULL,

    CONSTRAINT "ImatgeProjecteRecurs_pkey" PRIMARY KEY ("projecteId","recursId")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeTessella" (
    "hash" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "mida" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImatgeTessella_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeProjecteTessella" (
    "projecteId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImatgeProjecteTessella_pkey" PRIMARY KEY ("projecteId","hash")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeVersio" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "revisio" INTEGER NOT NULL,
    "document" JSONB NOT NULL,
    "documentHash" TEXT,
    "nom" TEXT,
    "automatica" BOOLEAN NOT NULL DEFAULT true,
    "miniaturaPath" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImatgeVersio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeExport" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "autorId" TEXT,
    "format" TEXT NOT NULL,
    "opcions" JSONB,
    "artboardId" TEXT,
    "preset" TEXT,
    "origen" TEXT NOT NULL DEFAULT 'SERVIDOR',
    "estat" TEXT NOT NULL DEFAULT 'PENDENT',
    "progres" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "documentHash" TEXT NOT NULL,
    "revisio" INTEGER NOT NULL,
    "path" TEXT,
    "mime" TEXT,
    "mida" INTEGER,
    "amplada" INTEGER,
    "alcada" INTEGER,
    "renderMs" INTEGER,
    "lotId" TEXT,
    "procedencia" JSONB,
    "recursId" TEXT,
    "procesId" TEXT,
    "leaseFins" TIMESTAMP(3),
    "descarregues" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completatAt" TIMESTAMP(3),

    CONSTRAINT "ImatgeExport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeComentari" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "exportId" TEXT,
    "pareId" TEXT,
    "autorId" TEXT,
    "nomExtern" TEXT,
    "enllacId" TEXT,
    "artboardId" TEXT,
    "capaId" TEXT,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "w" DOUBLE PRECISION,
    "h" DOUBLE PRECISION,
    "revisio" INTEGER,
    "text" TEXT NOT NULL,
    "mencions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "resolt" BOOLEAN NOT NULL DEFAULT false,
    "resoltPerId" TEXT,
    "resoltAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImatgeComentari_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgeAprovacio" (
    "id" TEXT NOT NULL,
    "projecteId" TEXT NOT NULL,
    "accio" TEXT NOT NULL,
    "estat" TEXT NOT NULL,
    "autorId" TEXT,
    "comentari" TEXT,
    "revisio" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImatgeAprovacio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ImatgePlantilla" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "descripcio" TEXT,
    "categoria" TEXT NOT NULL DEFAULT 'altres',
    "propietariId" TEXT,
    "espaiMunicipalId" TEXT,
    "global" BOOLEAN NOT NULL DEFAULT false,
    "marcaId" TEXT,
    "bloquejada" BOOLEAN NOT NULL DEFAULT false,
    "document" JSONB NOT NULL,
    "camps" JSONB NOT NULL,
    "amplada" INTEGER NOT NULL,
    "alcada" INTEGER NOT NULL,
    "miniaturaPath" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImatgePlantilla_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeProjecte_propietariId_updatedAt_idx" ON "ImatgeProjecte"("propietariId", "updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeProjecte_espaiMunicipalId_updatedAt_idx" ON "ImatgeProjecte"("espaiMunicipalId", "updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeProjecte_visibilitat_updatedAt_idx" ON "ImatgeProjecte"("visibilitat", "updatedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeProjecte_propostaEstat_idx" ON "ImatgeProjecte"("propostaEstat");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeProjecteMembre_userId_idx" ON "ImatgeProjecteMembre"("userId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeProjecteRecurs_recursId_idx" ON "ImatgeProjecteRecurs"("recursId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeProjecteTessella_hash_idx" ON "ImatgeProjecteTessella"("hash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeVersio_projecteId_createdAt_idx" ON "ImatgeVersio"("projecteId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeExport_projecteId_createdAt_idx" ON "ImatgeExport"("projecteId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeExport_estat_createdAt_idx" ON "ImatgeExport"("estat", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeComentari_projecteId_createdAt_idx" ON "ImatgeComentari"("projecteId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeComentari_pareId_idx" ON "ImatgeComentari"("pareId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgeAprovacio_projecteId_createdAt_idx" ON "ImatgeAprovacio"("projecteId", "createdAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgePlantilla_espaiMunicipalId_idx" ON "ImatgePlantilla"("espaiMunicipalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ImatgePlantilla_categoria_idx" ON "ImatgePlantilla"("categoria");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecte" ADD CONSTRAINT "ImatgeProjecte_propietariId_fkey" FOREIGN KEY ("propietariId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecte" ADD CONSTRAINT "ImatgeProjecte_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecte" ADD CONSTRAINT "ImatgeProjecte_marcaId_fkey" FOREIGN KEY ("marcaId") REFERENCES "VideoMarca"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecteMembre" ADD CONSTRAINT "ImatgeProjecteMembre_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "ImatgeProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecteMembre" ADD CONSTRAINT "ImatgeProjecteMembre_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecteRecurs" ADD CONSTRAINT "ImatgeProjecteRecurs_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "ImatgeProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecteRecurs" ADD CONSTRAINT "ImatgeProjecteRecurs_recursId_fkey" FOREIGN KEY ("recursId") REFERENCES "VideoRecurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecteTessella" ADD CONSTRAINT "ImatgeProjecteTessella_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "ImatgeProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeProjecteTessella" ADD CONSTRAINT "ImatgeProjecteTessella_hash_fkey" FOREIGN KEY ("hash") REFERENCES "ImatgeTessella"("hash") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeVersio" ADD CONSTRAINT "ImatgeVersio_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "ImatgeProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeExport" ADD CONSTRAINT "ImatgeExport_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "ImatgeProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeComentari" ADD CONSTRAINT "ImatgeComentari_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "ImatgeProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgeAprovacio" ADD CONSTRAINT "ImatgeAprovacio_projecteId_fkey" FOREIGN KEY ("projecteId") REFERENCES "ImatgeProjecte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgePlantilla" ADD CONSTRAINT "ImatgePlantilla_espaiMunicipalId_fkey" FOREIGN KEY ("espaiMunicipalId") REFERENCES "EspaiMunicipal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ImatgePlantilla" ADD CONSTRAINT "ImatgePlantilla_marcaId_fkey" FOREIGN KEY ("marcaId") REFERENCES "VideoMarca"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
