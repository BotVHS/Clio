-- CreateEnum
CREATE TYPE "TipusDocumentConeixement" AS ENUM ('PROGRAMA_ELECTORAL', 'PROGRAMA_MARC', 'NOTA_PREMSA', 'ALTRE');

-- CreateTable: Base de Coneixement (documents de referència pujats manualment)
CREATE TABLE "DocumentConeixement" (
    "id" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "fitxerNom" TEXT NOT NULL,
    "tipus" "TipusDocumentConeixement" NOT NULL DEFAULT 'ALTRE',
    "mimetype" TEXT NOT NULL,
    "mida" BIGINT NOT NULL,
    "rutaFisica" TEXT NOT NULL,
    "contingut" TEXT,
    "tags" TEXT[],
    "temesPrincipals" TEXT[],
    "processatEstat" "DriveProcessingEstat" NOT NULL DEFAULT 'NO_PROCESSAT',
    "processatAt" TIMESTAMP(3),
    "processatError" TEXT,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "embeddingAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentConeixement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DocumentConeixement_autorId_idx" ON "DocumentConeixement"("autorId");

-- CreateIndex
CREATE INDEX "DocumentConeixement_tipus_idx" ON "DocumentConeixement"("tipus");

-- AddForeignKey
ALTER TABLE "DocumentConeixement" ADD CONSTRAINT "DocumentConeixement_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
