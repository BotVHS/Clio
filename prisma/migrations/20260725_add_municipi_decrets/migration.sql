-- CreateTable MunicipiDecret
CREATE TABLE "MunicipiDecret" (
    "id" TEXT NOT NULL,
    "autorId" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "numero" TEXT,
    "data" TIMESTAMP(3) NOT NULL,
    "ajuntament" TEXT,
    "alcalde" TEXT,
    "contingut" TEXT,
    "resum" TEXT,
    "tags" TEXT[],
    "temesPrincipals" TEXT[],
    "estructura" JSONB,
    "processedAt" TIMESTAMP(3),
    "fitxerNom" TEXT,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "embeddingAt" TIMESTAMP(3),
    "analisi" JSONB,
    "analisiAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MunicipiDecret_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MunicipiDecret_autorId_idx" ON "MunicipiDecret"("autorId");
CREATE INDEX "MunicipiDecret_data_idx" ON "MunicipiDecret"("data");

-- AddForeignKey
ALTER TABLE "MunicipiDecret" ADD CONSTRAINT "MunicipiDecret_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
