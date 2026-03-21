-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'ASSESSOR');

-- CreateEnum
CREATE TYPE "TipusSessio" AS ENUM ('PLE', 'COMISSIO');

-- CreateEnum
CREATE TYPE "TipusIntervencio" AS ENUM (
  'PREGUNTA_GOVERN',
  'RESPOSTA_GOVERN',
  'DEFENSA_PROPOSICIO',
  'POSICIONAMENT',
  'COMPAREIXENCA_EXPOSICIO',
  'SESSIO_INFORMATIVA',
  'PROPOSTA_RESOLUCIO',
  'DEBAT_GENERAL'
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'ASSESSOR',
    "active" BOOLEAN NOT NULL DEFAULT true,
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
CREATE TABLE "Intervencio" (
    "id" TEXT NOT NULL,
    "comissioId" TEXT,
    "autorId" TEXT NOT NULL,
    "politic" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "tipusSessio" "TipusSessio",
    "tipusIntervencio" "TipusIntervencio" NOT NULL,
    "resum" TEXT,
    "textComplet" TEXT,
    "paginesPDF" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "temesPrincipals" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "linkVideo" TEXT,
    "valoracio" INTEGER,
    "notesPrivades" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Intervencio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ParlamentPerson" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "codiPersona" TEXT NOT NULL,
    "nomCerca" TEXT NOT NULL DEFAULT '',
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ParlamentPerson_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Comissio_nom_key" ON "Comissio"("nom");

-- CreateIndex
CREATE UNIQUE INDEX "ParlamentPerson_codiPersona_key" ON "ParlamentPerson"("codiPersona");

-- CreateIndex
CREATE INDEX "Intervencio_comissioId_idx" ON "Intervencio"("comissioId");

-- CreateIndex
CREATE INDEX "Intervencio_autorId_idx" ON "Intervencio"("autorId");

-- CreateIndex
CREATE INDEX "Intervencio_data_idx" ON "Intervencio"("data");

-- AddForeignKey
ALTER TABLE "Intervencio" ADD CONSTRAINT "Intervencio_comissioId_fkey" FOREIGN KEY ("comissioId") REFERENCES "Comissio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Intervencio" ADD CONSTRAINT "Intervencio_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
