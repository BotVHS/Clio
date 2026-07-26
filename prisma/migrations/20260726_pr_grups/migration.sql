-- AlterTable: agrupació de propostes de resolució (cada subproposta passa a ser una proposta pròpia)
ALTER TABLE "PropostaResolucio" ADD COLUMN "grupId" TEXT;
ALTER TABLE "PropostaResolucio" ADD COLUMN "grupTitol" TEXT;
ALTER TABLE "PropostaResolucio" ADD COLUMN "grupOrdre" INTEGER;
ALTER TABLE "PropostaResolucio" ADD COLUMN "esSubdivisio" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "PropostaResolucio_grupId_idx" ON "PropostaResolucio"("grupId");
