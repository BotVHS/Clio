-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'ASSESSOR');

-- CreateEnum
CREATE TYPE "TipusPunt" AS ENUM ('SESSIO_INFORMATIVA', 'COMPAREIXENCA', 'PROPOSTA_RESOLUCIO', 'SOL_LICITUD', 'PREGUNTA_ORAL', 'DEBAT_GENERAL');

-- CreateEnum
CREATE TYPE "Votacio" AS ENUM ('APROVAT', 'REBUTJAT', 'ABSTENCIO', 'SENSE_VOTACIO', 'NO_HI_EREM');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'ASSESSOR',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Comissio" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Comissio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sessio" (
    "id" TEXT NOT NULL,
    "comissioId" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "hora" TEXT NOT NULL,
    "descripcio" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Sessio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Intervencio" (
    "id" TEXT NOT NULL,
    "sessioId" TEXT,
    "comissioId" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "punt" TEXT NOT NULL,
    "tipusPunt" "TipusPunt" NOT NULL,
    "quiInterve" TEXT NOT NULL,
    "linkVideo" TEXT,
    "resum" TEXT,
    "textComplet" TEXT,
    "votacio" "Votacio",
    "tags" TEXT[],
    "valoracio" INTEGER,
    "notesPrivades" TEXT,
    "data" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Intervencio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Comissio_nom_key" ON "Comissio"("nom");

-- CreateIndex
CREATE INDEX "Sessio_comissioId_idx" ON "Sessio"("comissioId");

-- CreateIndex
CREATE INDEX "Sessio_data_idx" ON "Sessio"("data");

-- CreateIndex
CREATE INDEX "Intervencio_comissioId_idx" ON "Intervencio"("comissioId");

-- CreateIndex
CREATE INDEX "Intervencio_sessioId_idx" ON "Intervencio"("sessioId");

-- CreateIndex
CREATE INDEX "Intervencio_autorId_idx" ON "Intervencio"("autorId");

-- CreateIndex
CREATE INDEX "Intervencio_data_idx" ON "Intervencio"("data");

-- AddForeignKey
ALTER TABLE "Sessio" ADD CONSTRAINT "Sessio_comissioId_fkey" FOREIGN KEY ("comissioId") REFERENCES "Comissio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervencio" ADD CONSTRAINT "Intervencio_sessioId_fkey" FOREIGN KEY ("sessioId") REFERENCES "Sessio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervencio" ADD CONSTRAINT "Intervencio_comissioId_fkey" FOREIGN KEY ("comissioId") REFERENCES "Comissio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervencio" ADD CONSTRAINT "Intervencio_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
