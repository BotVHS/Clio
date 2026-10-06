-- Mòdul Parlament: òrgans i composició, agenda i sessions (Plens i Comissions)
-- amb ordre del dia, acords, DSPC, transcripcions i vídeos del Canal Parlament
-- amb les intervencions; intervencions del Govern (dades obertes). Idempotent
-- (es pot tornar a executar).

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ParlamentOrganTipus" AS ENUM ('PLE', 'MESA', 'JUNTA_PORTAVEUS', 'DIPUTACIO_PERMANENT', 'COMISSIO_LEGISLATIVA', 'COMISSIO_REGLAMENT', 'CONTROL', 'SEGUIMENT', 'ESTUDI', 'INVESTIGACIO', 'PONENCIA', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ParlamentOrganCarrec" AS ENUM ('PRESIDENT', 'VICEPRESIDENT', 'SECRETARI', 'PORTAVEU', 'MEMBRE', 'SUPLENT', 'ALTRE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "ParlamentSessioEstat" AS ENUM ('CONVOCADA', 'CELEBRADA', 'SUSPESA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentOrgan" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "codi" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "sigla" TEXT,
    "tipus" "ParlamentOrganTipus" NOT NULL DEFAULT 'ALTRE',
    "url" TEXT,
    "ambits" TEXT,
    "dataConstitucio" TIMESTAMP(3),
    "finalitzada" BOOLEAN NOT NULL DEFAULT false,
    "ponencies" JSONB,
    "composicioAt" TIMESTAMP(3),
    "sessionsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentOrgan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentOrganMembre" (
    "id" TEXT NOT NULL,
    "organId" TEXT NOT NULL,
    "diputatCodi" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "grupNom" TEXT,
    "carrec" "ParlamentOrganCarrec" NOT NULL DEFAULT 'MEMBRE',
    "carrecText" TEXT,
    "desde" TIMESTAMP(3),
    "fins" TIMESTAMP(3),
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentOrganMembre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentSessio" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "organId" TEXT,
    "organCodi" TEXT NOT NULL,
    "organNom" TEXT NOT NULL,
    "numSessio" TEXT,
    "pOd0" TEXT,
    "data" TIMESTAMP(3) NOT NULL,
    "hora" TEXT,
    "horaText" TEXT,
    "condicio" TEXT,
    "caracter" TEXT,
    "tipus" TEXT,
    "lloc" TEXT,
    "estat" "ParlamentSessioEstat" NOT NULL DEFAULT 'CONVOCADA',
    "directe" BOOLEAN NOT NULL DEFAULT false,
    "aparicio" TIMESTAMP(3),
    "urlOrdreDia" TEXT,
    "urlPrevisio" TEXT,
    "urlAcords" TEXT,
    "dspc" JSONB,
    "transcripcions" JSONB,
    "votacions" JSONB,
    "ordreDiaAt" TIMESTAMP(3),
    "acordsAt" TIMESTAMP(3),
    "votacionsAt" TIMESTAMP(3),
    "agendaVistaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentSessio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentPuntOrdre" (
    "id" TEXT NOT NULL,
    "sessioId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "titol" TEXT NOT NULL,
    "numTrams" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "proponents" TEXT,
    "tramit" TEXT,
    "nota" TEXT,
    "refs" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentPuntOrdre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentAcordSessio" (
    "id" TEXT NOT NULL,
    "sessioId" TEXT NOT NULL,
    "ordre" INTEGER NOT NULL,
    "titol" TEXT NOT NULL,
    "numTram" TEXT,
    "text" TEXT NOT NULL,
    "resultat" TEXT,
    "organSigla" TEXT,
    "votsFavor" INTEGER,
    "votsContra" INTEGER,
    "votsAbstencio" INTEGER,
    "votsGrups" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentAcordSessio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentSessioVideo" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "sessioId" TEXT,
    "videoId" TEXT NOT NULL,
    "agrupacio" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "descripcio" TEXT,
    "organNom" TEXT,
    "data" TIMESTAMP(3) NOT NULL,
    "duradaSeg" INTEGER,
    "signes" BOOLEAN NOT NULL DEFAULT false,
    "urlHls" TEXT,
    "urlAudio" TEXT,
    "numEstrats" INTEGER,
    "estratsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentSessioVideo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentIntervencioVideo" (
    "id" TEXT NOT NULL,
    "videoId" TEXT NOT NULL,
    "estratId" TEXT NOT NULL,
    "fragmentId" TEXT,
    "ordre" INTEGER NOT NULL,
    "inici" TEXT,
    "offsetSeg" INTEGER NOT NULL,
    "fiSeg" INTEGER,
    "duradaSeg" INTEGER,
    "tipus" TEXT,
    "orador" TEXT NOT NULL,
    "grup" TEXT,
    "diputatCodi" TEXT,
    "grupCodi" TEXT,
    "urlHls" TEXT,
    "keyframe" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ParlamentIntervencioVideo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "ParlamentIntervencioGovern" (
    "id" TEXT NOT NULL,
    "espaiId" TEXT NOT NULL,
    "legislatura" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "carrec" TEXT,
    "departament" TEXT,
    "data" TIMESTAMP(3),
    "sessioPlenaria" TEXT,
    "tipus" TEXT,
    "descripcio" TEXT,
    "numTram" TEXT,
    "urlTranscripcio" TEXT,
    "urlVideo" TEXT,
    "videoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParlamentIntervencioGovern_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentOrgan_espaiId_legislatura_tipus_idx" ON "ParlamentOrgan"("espaiId", "legislatura", "tipus");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentOrgan_espaiId_legislatura_codi_key" ON "ParlamentOrgan"("espaiId", "legislatura", "codi");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentOrganMembre_diputatCodi_idx" ON "ParlamentOrganMembre"("diputatCodi");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentOrganMembre_organId_diputatCodi_carrec_key" ON "ParlamentOrganMembre"("organId", "diputatCodi", "carrec");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentSessio_espaiId_legislatura_organCodi_numSessio_idx" ON "ParlamentSessio"("espaiId", "legislatura", "organCodi", "numSessio");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentSessio_espaiId_data_idx" ON "ParlamentSessio"("espaiId", "data");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentSessio_organId_data_idx" ON "ParlamentSessio"("organId", "data");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentSessio_espaiId_pOd0_key" ON "ParlamentSessio"("espaiId", "pOd0");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentPuntOrdre_sessioId_ordre_key" ON "ParlamentPuntOrdre"("sessioId", "ordre");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentAcordSessio_numTram_idx" ON "ParlamentAcordSessio"("numTram");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentAcordSessio_sessioId_ordre_key" ON "ParlamentAcordSessio"("sessioId", "ordre");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentSessioVideo_sessioId_idx" ON "ParlamentSessioVideo"("sessioId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentSessioVideo_espaiId_data_idx" ON "ParlamentSessioVideo"("espaiId", "data");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentSessioVideo_espaiId_videoId_key" ON "ParlamentSessioVideo"("espaiId", "videoId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentIntervencioVideo_videoId_ordre_idx" ON "ParlamentIntervencioVideo"("videoId", "ordre");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentIntervencioVideo_diputatCodi_idx" ON "ParlamentIntervencioVideo"("diputatCodi");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentIntervencioVideo_videoId_estratId_key" ON "ParlamentIntervencioVideo"("videoId", "estratId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentIntervencioGovern_espaiId_data_idx" ON "ParlamentIntervencioGovern"("espaiId", "data");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ParlamentIntervencioGovern_numTram_idx" ON "ParlamentIntervencioGovern"("numTram");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentIntervencioGovern_espaiId_clau_key" ON "ParlamentIntervencioGovern"("espaiId", "clau");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentOrgan" ADD CONSTRAINT "ParlamentOrgan_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentOrganMembre" ADD CONSTRAINT "ParlamentOrganMembre_organId_fkey" FOREIGN KEY ("organId") REFERENCES "ParlamentOrgan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentSessio" ADD CONSTRAINT "ParlamentSessio_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentSessio" ADD CONSTRAINT "ParlamentSessio_organId_fkey" FOREIGN KEY ("organId") REFERENCES "ParlamentOrgan"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentPuntOrdre" ADD CONSTRAINT "ParlamentPuntOrdre_sessioId_fkey" FOREIGN KEY ("sessioId") REFERENCES "ParlamentSessio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentAcordSessio" ADD CONSTRAINT "ParlamentAcordSessio_sessioId_fkey" FOREIGN KEY ("sessioId") REFERENCES "ParlamentSessio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentSessioVideo" ADD CONSTRAINT "ParlamentSessioVideo_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentSessioVideo" ADD CONSTRAINT "ParlamentSessioVideo_sessioId_fkey" FOREIGN KEY ("sessioId") REFERENCES "ParlamentSessio"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentIntervencioVideo" ADD CONSTRAINT "ParlamentIntervencioVideo_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "ParlamentSessioVideo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "ParlamentIntervencioGovern" ADD CONSTRAINT "ParlamentIntervencioGovern_espaiId_fkey" FOREIGN KEY ("espaiId") REFERENCES "EspaiParlamentari"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Permís nou «agenda» (VIEW): als rols que ja veien els plens se'ls dona
-- automàticament (els rols de sistema ja tenen permisos complets).
UPDATE "ParlamentRol"
SET "permisos" = "permisos" || '{"agenda": "VIEW"}'::jsonb
WHERE jsonb_typeof("permisos") = 'object'
  AND NOT ("permisos" ? 'agenda')
  AND ("permisos"->>'plens') IN ('VIEW', 'EDIT');
