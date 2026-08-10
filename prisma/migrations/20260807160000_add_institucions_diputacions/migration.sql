-- CreateTable
CREATE TABLE IF NOT EXISTS "Diputacio" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "codiEns" TEXT,
    "poblacio" INTEGER,
    "colorPrimari" TEXT,
    "urlTransparencia" TEXT,
    "urlDadesObertes" TEXT,
    "urlPscp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Diputacio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiputacioCarrec" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "grupPolitic" TEXT,
    "carrec" TEXT,
    "areaDelegada" TEXT,
    "dedicacio" TEXT,
    "contacte" JSONB,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "mandatInici" TIMESTAMP(3),
    "mandatFi" TIMESTAMP(3),
    "autorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiputacioCarrec_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiputacioRetribucio" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "any" INTEGER NOT NULL,
    "nom" TEXT NOT NULL,
    "grupPolitic" TEXT,
    "carrec" TEXT,
    "regimDedicacio" TEXT,
    "importAnualBrut" DECIMAL(65,30),
    "dietaPerSessio" DECIMAL(65,30),
    "fontUrl" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioRetribucio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiputacioPressupost" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "anyExercici" INTEGER NOT NULL,
    "classificacioTipus" TEXT NOT NULL,
    "classificacioCodi" TEXT,
    "concepte" TEXT,
    "import" DECIMAL(65,30) NOT NULL,
    "fontUrl" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioPressupost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiputacioLicitacio" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "expedient" TEXT,
    "objecte" TEXT NOT NULL,
    "adjudicatari" TEXT,
    "importAdjudicacio" DECIMAL(65,30),
    "dataPublicacio" TIMESTAMP(3),
    "dataAdjudicacio" TIMESTAMP(3),
    "estat" TEXT,
    "url" TEXT,
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioLicitacio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiputacioActa" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "organ" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "titol" TEXT,
    "pdfUrl" TEXT,
    "textExtret" TEXT,
    "resum" TEXT,
    "embedding" JSONB,
    "embeddingModel" TEXT,
    "embeddingAt" TIMESTAMP(3),
    "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioActa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiputacioAgendaEntry" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "persona" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "horaInici" TEXT,
    "activitat" TEXT NOT NULL,
    "lloc" TEXT,
    "font" TEXT NOT NULL,
    "externalId" TEXT,
    "autorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioAgendaEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiputacioSyncLog" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT,
    "dataset" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "itemsCreats" INTEGER NOT NULL DEFAULT 0,
    "itemsActualitzats" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "DiputacioSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiputacioAnalisi" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT NOT NULL,
    "anyExercici" INTEGER NOT NULL,
    "resultat" JSONB NOT NULL,
    "generatPer" TEXT,
    "generatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioAnalisi_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "DiputacioIAQuery" (
    "id" TEXT NOT NULL,
    "diputacioId" TEXT,
    "userId" TEXT NOT NULL,
    "pregunta" TEXT NOT NULL,
    "resposta" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiputacioIAQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Diputacio_slug_key" ON "Diputacio"("slug");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioCarrec_diputacioId_idx" ON "DiputacioCarrec"("diputacioId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioRetribucio_diputacioId_any_idx" ON "DiputacioRetribucio"("diputacioId", "any");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioRetribucio_diputacioId_any_nom_key" ON "DiputacioRetribucio"("diputacioId", "any", "nom");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioPressupost_diputacioId_anyExercici_idx" ON "DiputacioPressupost"("diputacioId", "anyExercici");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioLicitacio_diputacioId_dataPublicacio_idx" ON "DiputacioLicitacio"("diputacioId", "dataPublicacio");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioActa_diputacioId_data_idx" ON "DiputacioActa"("diputacioId", "data");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioAgendaEntry_diputacioId_data_idx" ON "DiputacioAgendaEntry"("diputacioId", "data");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioAgendaEntry_diputacioId_externalId_key" ON "DiputacioAgendaEntry"("diputacioId", "externalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioSyncLog_diputacioId_dataset_idx" ON "DiputacioSyncLog"("diputacioId", "dataset");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DiputacioAnalisi_diputacioId_anyExercici_key" ON "DiputacioAnalisi"("diputacioId", "anyExercici");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DiputacioIAQuery_diputacioId_idx" ON "DiputacioIAQuery"("diputacioId");

-- AddForeignKey
ALTER TABLE "DiputacioCarrec" ADD CONSTRAINT "DiputacioCarrec_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioCarrec" ADD CONSTRAINT "DiputacioCarrec_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioRetribucio" ADD CONSTRAINT "DiputacioRetribucio_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioPressupost" ADD CONSTRAINT "DiputacioPressupost_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioLicitacio" ADD CONSTRAINT "DiputacioLicitacio_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioActa" ADD CONSTRAINT "DiputacioActa_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioAgendaEntry" ADD CONSTRAINT "DiputacioAgendaEntry_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioAgendaEntry" ADD CONSTRAINT "DiputacioAgendaEntry_autorId_fkey" FOREIGN KEY ("autorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioSyncLog" ADD CONSTRAINT "DiputacioSyncLog_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioAnalisi" ADD CONSTRAINT "DiputacioAnalisi_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioIAQuery" ADD CONSTRAINT "DiputacioIAQuery_diputacioId_fkey" FOREIGN KEY ("diputacioId") REFERENCES "Diputacio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiputacioIAQuery" ADD CONSTRAINT "DiputacioIAQuery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
