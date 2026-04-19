-- CreateTable Comarca
CREATE TABLE "Comarca" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "territori" "TerritoriJovent" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Comarca_pkey" PRIMARY KEY ("id")
);

-- CreateTable Municipi
CREATE TABLE "Municipi" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "comarcaId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Municipi_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Comarca_nom_territori_key" ON "Comarca"("nom", "territori");
CREATE INDEX "Comarca_territori_idx" ON "Comarca"("territori");
CREATE UNIQUE INDEX "Municipi_nom_comarcaId_key" ON "Municipi"("nom", "comarcaId");
CREATE INDEX "Municipi_comarcaId_idx" ON "Municipi"("comarcaId");

-- AddForeignKey
ALTER TABLE "Municipi" ADD CONSTRAINT "Municipi_comarcaId_fkey"
    FOREIGN KEY ("comarcaId") REFERENCES "Comarca"("id") ON DELETE CASCADE ON UPDATE CASCADE;
