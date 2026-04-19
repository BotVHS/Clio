-- CreateTable ComarcaSinonim
CREATE TABLE "ComarcaSinonim" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "comarcaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ComarcaSinonim_pkey" PRIMARY KEY ("id")
);

-- CreateTable MunicipiSinonim
CREATE TABLE "MunicipiSinonim" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "municipiId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MunicipiSinonim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ComarcaSinonim_nom_key" ON "ComarcaSinonim"("nom");
CREATE INDEX "ComarcaSinonim_comarcaId_idx" ON "ComarcaSinonim"("comarcaId");

CREATE UNIQUE INDEX "MunicipiSinonim_nom_key" ON "MunicipiSinonim"("nom");
CREATE INDEX "MunicipiSinonim_municipiId_idx" ON "MunicipiSinonim"("municipiId");

-- AddForeignKey
ALTER TABLE "ComarcaSinonim" ADD CONSTRAINT "ComarcaSinonim_comarcaId_fkey"
    FOREIGN KEY ("comarcaId") REFERENCES "Comarca"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MunicipiSinonim" ADD CONSTRAINT "MunicipiSinonim_municipiId_fkey"
    FOREIGN KEY ("municipiId") REFERENCES "Municipi"("id") ON DELETE CASCADE ON UPDATE CASCADE;
