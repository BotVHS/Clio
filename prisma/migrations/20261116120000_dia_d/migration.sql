-- Dia D: interventors, apoderats, coordinació per àmbits, sol·licituds, incidències,
-- actes i recomptes. Idempotent.

DO $$ BEGIN
  CREATE TYPE "DiaDTipusEleccio" AS ENUM ('MUNICIPALS', 'PARLAMENT', 'GENERALS', 'EUROPEES', 'CONSULTA', 'ALTRES');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDEstatEleccio" AS ENUM ('PREPARACIO', 'ACTIVA', 'ESCRUTINI', 'TANCADA', 'ARXIVADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDNivellAmbit" AS ENUM ('NACIONAL', 'VEGUERIA', 'COMARCA', 'MUNICIPI', 'COLEGI');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDRolPersona" AS ENUM ('INTERVENTOR', 'INTERVENTOR_SUPLENT', 'APODERAT', 'COORDINADOR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDEstatAcreditacio" AS ENUM ('PENDENT_DADES', 'PREPARADA', 'PRESENTADA_JE', 'ACREDITADA', 'REBUTJADA', 'ANULLADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDTorn" AS ENUM ('COMPLET', 'MATI', 'TARDA', 'ESCRUTINI');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDFase" AS ENUM ('PREPARACIO', 'CONSTITUCIO', 'OBERTURA', 'VOTACIO', 'TANCAMENT', 'VOT_CORREU', 'ESCRUTINI', 'ACTES', 'LLIURAMENT', 'POSTERIOR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDTipusCheckin" AS ENUM ('ARRIBADA', 'RELLEU', 'SORTIDA', 'ABSENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDGravetat" AS ENUM ('BAIXA', 'MITJANA', 'ALTA', 'CRITICA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDTipusSollicitud" AS ENUM ('AJUDA', 'SUBSTITUCIO', 'RELLEU_MENJAR', 'MATERIAL', 'CONSULTA_LEGAL', 'APODERAT_NECESSARI', 'TRANSPORT', 'ACREDITACIO', 'ALTRES');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDPrioritat" AS ENUM ('BAIXA', 'NORMAL', 'ALTA', 'URGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDEstatTriatge" AS ENUM ('OBERTA', 'PRESA', 'EN_CURS', 'RESOLTA', 'CANCELLADA', 'DESCARTADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDEstatActa" AS ENUM ('PENDENT_IA', 'PROCESSANT_IA', 'PENDENT_REVISIO', 'VALIDADA', 'AMB_DISCREPANCIES', 'REBUTJADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDFontRecompte" AS ENUM ('INTERVENTOR', 'ACTA_IA', 'ACTA_VALIDADA', 'PROVISIONAL', 'OFICIAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DiaDTipusMissatge" AS ENUM ('AVIS', 'ALERTA', 'INSTRUCCIO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "NotificacioTipus" ADD VALUE IF NOT EXISTS 'DIA_D';

CREATE TABLE IF NOT EXISTS "DiaDEleccio" (
    "id" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "tipus" "DiaDTipusEleccio" NOT NULL,
    "data" DATE NOT NULL,
    "estat" "DiaDEstatEleccio" NOT NULL DEFAULT 'PREPARACIO',
    "ambitDescripcio" TEXT,
    "horaObertura" TEXT NOT NULL DEFAULT '09:00',
    "horaTancament" TEXT NOT NULL DEFAULT '20:00',
    "configEscalat" JSONB,
    "iaPermetExterna" BOOLEAN NOT NULL DEFAULT false,
    "purgaDadesAt" TIMESTAMP(3),
    "dadesPurgadesAt" TIMESTAMP(3),
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDEleccio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDCandidatura" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "sigles" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "color" TEXT,
    "propia" BOOLEAN NOT NULL DEFAULT false,
    "ambitIne" TEXT NOT NULL DEFAULT '',
    "circumscripcio" TEXT,
    "ordre" INTEGER NOT NULL DEFAULT 0,
    "sinonims" TEXT[],

    CONSTRAINT "DiaDCandidatura_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDColegi" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "adreca" TEXT,
    "municipiIne" VARCHAR(5) NOT NULL,
    "municipiNom" TEXT,
    "comarcaCodi" TEXT,
    "vegueriaCodi" TEXT,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDColegi_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDMesa" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "colegiId" TEXT,
    "provincia" VARCHAR(2) NOT NULL,
    "municipiIne" VARCHAR(5) NOT NULL,
    "districte" VARCHAR(2) NOT NULL,
    "seccio" VARCHAR(3) NOT NULL,
    "mesa" VARCHAR(1) NOT NULL,
    "electors" INTEGER,
    "comarcaCodi" TEXT,
    "vegueriaCodi" TEXT,
    "prioritaria" BOOLEAN NOT NULL DEFAULT false,
    "constituidaAt" TIMESTAMP(3),
    "tancadaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDMesa_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDPersona" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "nom" TEXT NOT NULL,
    "dniXifrat" TEXT,
    "dniHash" TEXT,
    "dniFinal" VARCHAR(4),
    "telefonXifrat" TEXT,
    "telefonHash" TEXT,
    "emailXifrat" TEXT,
    "userId" TEXT,
    "rolPrincipal" "DiaDRolPersona" NOT NULL,
    "municipiIne" VARCHAR(5),
    "notes" TEXT,
    "consentimentAt" TIMESTAMP(3),
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDPersona_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDAssignacio" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "rol" "DiaDRolPersona" NOT NULL,
    "mesaId" TEXT,
    "colegiId" TEXT,
    "municipiIne" VARCHAR(5),
    "torn" "DiaDTorn" NOT NULL DEFAULT 'COMPLET',
    "estatAcreditacio" "DiaDEstatAcreditacio" NOT NULL DEFAULT 'PENDENT_DADES',
    "acreditacioRef" TEXT,
    "acreditacioAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDAssignacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDCoordinacio" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "nivell" "DiaDNivellAmbit" NOT NULL,
    "vegueriaCodi" TEXT,
    "comarcaCodi" TEXT,
    "municipiIne" VARCHAR(5),
    "colegiId" TEXT,
    "principal" BOOLEAN NOT NULL DEFAULT false,
    "actiu" BOOLEAN NOT NULL DEFAULT true,
    "tornInici" TIMESTAMP(3),
    "tornFi" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDCoordinacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDAcces" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "caducaAt" TIMESTAMP(3) NOT NULL,
    "revocatAt" TIMESTAMP(3),
    "intentsFallits" INTEGER NOT NULL DEFAULT 0,
    "bloquejatFins" TIMESTAMP(3),
    "enviatPer" TEXT,
    "darrerAccesAt" TIMESTAMP(3),
    "creatPerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDAcces_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDSessio" (
    "id" TEXT NOT NULL,
    "accesId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "caducaAt" TIMESTAMP(3) NOT NULL,
    "revocadaAt" TIMESTAMP(3),
    "uaHash" TEXT,
    "darrerUsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDSessio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDCheckin" (
    "id" TEXT NOT NULL,
    "assignacioId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "tipus" "DiaDTipusCheckin" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientAt" TIMESTAMP(3),
    "clientId" TEXT NOT NULL,

    CONSTRAINT "DiaDCheckin_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDChecklistResposta" (
    "id" TEXT NOT NULL,
    "mesaId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "fase" "DiaDFase" NOT NULL,
    "itemId" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "nota" TEXT,
    "respostaAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clientId" TEXT,

    CONSTRAINT "DiaDChecklistResposta_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDIncidencia" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "mesaId" TEXT,
    "colegiId" TEXT,
    "municipiIne" VARCHAR(5) NOT NULL,
    "comarcaCodi" TEXT,
    "vegueriaCodi" TEXT,
    "creadaPerPersonaId" TEXT,
    "creadaPerUserId" TEXT,
    "codi" TEXT NOT NULL,
    "titol" TEXT NOT NULL,
    "gravetat" "DiaDGravetat" NOT NULL,
    "fase" "DiaDFase" NOT NULL,
    "descripcio" TEXT NOT NULL,
    "protestaFormulada" BOOLEAN NOT NULL DEFAULT false,
    "consignadaActa" BOOLEAN NOT NULL DEFAULT false,
    "reclamacioJE" BOOLEAN NOT NULL DEFAULT false,
    "estat" "DiaDEstatTriatge" NOT NULL DEFAULT 'OBERTA',
    "prioritat" "DiaDPrioritat" NOT NULL DEFAULT 'NORMAL',
    "nivellActual" "DiaDNivellAmbit" NOT NULL,
    "assignadaAId" TEXT,
    "presaAt" TIMESTAMP(3),
    "primeraRespostaAt" TIMESTAMP(3),
    "resoltaAt" TIMESTAMP(3),
    "escalaAt" TIMESTAMP(3),
    "escalats" INTEGER NOT NULL DEFAULT 0,
    "resolucio" TEXT,
    "clientId" TEXT,
    "ocorregudaAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDIncidencia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDSollicitud" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "mesaId" TEXT,
    "colegiId" TEXT,
    "municipiIne" VARCHAR(5) NOT NULL,
    "comarcaCodi" TEXT,
    "vegueriaCodi" TEXT,
    "creadaPerPersonaId" TEXT,
    "creadaPerUserId" TEXT,
    "tipus" "DiaDTipusSollicitud" NOT NULL,
    "prioritat" "DiaDPrioritat" NOT NULL DEFAULT 'NORMAL',
    "descripcio" TEXT,
    "estat" "DiaDEstatTriatge" NOT NULL DEFAULT 'OBERTA',
    "nivellActual" "DiaDNivellAmbit" NOT NULL,
    "assignadaAId" TEXT,
    "presaAt" TIMESTAMP(3),
    "primeraRespostaAt" TIMESTAMP(3),
    "resoltaAt" TIMESTAMP(3),
    "escalaAt" TIMESTAMP(3),
    "escalats" INTEGER NOT NULL DEFAULT 0,
    "incidenciaId" TEXT,
    "clientId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDSollicitud_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDMissatgeFil" (
    "id" TEXT NOT NULL,
    "sollicitudId" TEXT,
    "incidenciaId" TEXT,
    "autorPersonaId" TEXT,
    "autorUserId" TEXT,
    "autorNom" TEXT,
    "text" TEXT NOT NULL,
    "intern" BOOLEAN NOT NULL DEFAULT false,
    "clientId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDMissatgeFil_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDEscalat" (
    "id" TEXT NOT NULL,
    "entitat" TEXT NOT NULL,
    "entitatId" TEXT NOT NULL,
    "deNivell" "DiaDNivellAmbit" NOT NULL,
    "aNivell" "DiaDNivellAmbit" NOT NULL,
    "motiu" TEXT NOT NULL,
    "perPersonaId" TEXT,
    "perUserId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDEscalat_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDFitxer" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "mida" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "encryptedFileKey" TEXT,
    "encryptionIV" TEXT,
    "encryptionAuthTag" TEXT,
    "actaId" TEXT,
    "incidenciaId" TEXT,
    "pujatPerPersonaId" TEXT,
    "pujatPerUserId" TEXT,
    "capturatAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDFitxer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDActa" (
    "id" TEXT NOT NULL,
    "mesaId" TEXT NOT NULL,
    "personaId" TEXT,
    "estat" "DiaDEstatActa" NOT NULL DEFAULT 'PENDENT_IA',
    "iaProveidor" TEXT,
    "iaModel" TEXT,
    "iaError" TEXT,
    "valorsExtrets" JSONB,
    "discrepancies" JSONB,
    "validadaPerPersonaId" TEXT,
    "validadaPerUserId" TEXT,
    "validadaAt" TIMESTAMP(3),
    "clientId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDActa_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDRecompte" (
    "id" TEXT NOT NULL,
    "mesaId" TEXT NOT NULL,
    "font" "DiaDFontRecompte" NOT NULL,
    "actaId" TEXT,
    "electors" INTEGER,
    "votants" INTEGER NOT NULL,
    "nuls" INTEGER NOT NULL,
    "blanc" INTEGER NOT NULL,
    "valids" INTEGER,
    "certificacions" INTEGER,
    "registratPerPersonaId" TEXT,
    "registratPerUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiaDRecompte_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDRecompteLinia" (
    "id" TEXT NOT NULL,
    "recompteId" TEXT NOT NULL,
    "candidaturaId" TEXT NOT NULL,
    "vots" INTEGER NOT NULL,

    CONSTRAINT "DiaDRecompteLinia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDParticipacio" (
    "id" TEXT NOT NULL,
    "mesaId" TEXT NOT NULL,
    "hora" TEXT NOT NULL,
    "votants" INTEGER NOT NULL,
    "personaId" TEXT,
    "clientId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDParticipacio_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDMissatge" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "tipus" "DiaDTipusMissatge" NOT NULL,
    "text" TEXT NOT NULL,
    "destiNivell" "DiaDNivellAmbit",
    "destiRef" TEXT,
    "destiRol" "DiaDRolPersona",
    "requereixConfirmacio" BOOLEAN NOT NULL DEFAULT false,
    "autorUserId" TEXT,
    "autorPersonaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDMissatge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DiaDMissatgeLectura" (
    "missatgeId" TEXT NOT NULL,
    "personaId" TEXT NOT NULL,
    "llegitAt" TIMESTAMP(3),
    "confirmatAt" TIMESTAMP(3),

    CONSTRAINT "DiaDMissatgeLectura_pkey" PRIMARY KEY ("missatgeId","personaId")
);

CREATE TABLE IF NOT EXISTS "DiaDAlertaAck" (
    "id" TEXT NOT NULL,
    "eleccioId" TEXT NOT NULL,
    "clau" TEXT NOT NULL,
    "ackPerUserId" TEXT,
    "nota" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiaDAlertaAck_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "DiaDEleccio_estat_data_idx" ON "DiaDEleccio"("estat", "data");

CREATE INDEX IF NOT EXISTS "DiaDCandidatura_eleccioId_idx" ON "DiaDCandidatura"("eleccioId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDCandidatura_eleccioId_sigles_ambitIne_key" ON "DiaDCandidatura"("eleccioId", "sigles", "ambitIne");

CREATE INDEX IF NOT EXISTS "DiaDColegi_eleccioId_comarcaCodi_idx" ON "DiaDColegi"("eleccioId", "comarcaCodi");

CREATE INDEX IF NOT EXISTS "DiaDColegi_eleccioId_vegueriaCodi_idx" ON "DiaDColegi"("eleccioId", "vegueriaCodi");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDColegi_eleccioId_municipiIne_nom_key" ON "DiaDColegi"("eleccioId", "municipiIne", "nom");

CREATE INDEX IF NOT EXISTS "DiaDMesa_eleccioId_colegiId_idx" ON "DiaDMesa"("eleccioId", "colegiId");

CREATE INDEX IF NOT EXISTS "DiaDMesa_eleccioId_comarcaCodi_idx" ON "DiaDMesa"("eleccioId", "comarcaCodi");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDMesa_eleccioId_municipiIne_districte_seccio_mesa_key" ON "DiaDMesa"("eleccioId", "municipiIne", "districte", "seccio", "mesa");

CREATE INDEX IF NOT EXISTS "DiaDPersona_eleccioId_rolPrincipal_idx" ON "DiaDPersona"("eleccioId", "rolPrincipal");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDPersona_eleccioId_dniHash_key" ON "DiaDPersona"("eleccioId", "dniHash");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDPersona_eleccioId_userId_key" ON "DiaDPersona"("eleccioId", "userId");

CREATE INDEX IF NOT EXISTS "DiaDAssignacio_eleccioId_mesaId_idx" ON "DiaDAssignacio"("eleccioId", "mesaId");

CREATE INDEX IF NOT EXISTS "DiaDAssignacio_eleccioId_colegiId_idx" ON "DiaDAssignacio"("eleccioId", "colegiId");

CREATE INDEX IF NOT EXISTS "DiaDAssignacio_personaId_idx" ON "DiaDAssignacio"("personaId");

CREATE INDEX IF NOT EXISTS "DiaDCoordinacio_eleccioId_nivell_idx" ON "DiaDCoordinacio"("eleccioId", "nivell");

CREATE INDEX IF NOT EXISTS "DiaDCoordinacio_personaId_idx" ON "DiaDCoordinacio"("personaId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDAcces_tokenHash_key" ON "DiaDAcces"("tokenHash");

CREATE INDEX IF NOT EXISTS "DiaDAcces_personaId_idx" ON "DiaDAcces"("personaId");

CREATE INDEX IF NOT EXISTS "DiaDSessio_personaId_idx" ON "DiaDSessio"("personaId");

CREATE INDEX IF NOT EXISTS "DiaDCheckin_assignacioId_idx" ON "DiaDCheckin"("assignacioId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDCheckin_personaId_clientId_key" ON "DiaDCheckin"("personaId", "clientId");

CREATE INDEX IF NOT EXISTS "DiaDChecklistResposta_mesaId_fase_idx" ON "DiaDChecklistResposta"("mesaId", "fase");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDChecklistResposta_mesaId_personaId_itemId_key" ON "DiaDChecklistResposta"("mesaId", "personaId", "itemId");

CREATE INDEX IF NOT EXISTS "DiaDIncidencia_eleccioId_estat_nivellActual_idx" ON "DiaDIncidencia"("eleccioId", "estat", "nivellActual");

CREATE INDEX IF NOT EXISTS "DiaDIncidencia_eleccioId_updatedAt_idx" ON "DiaDIncidencia"("eleccioId", "updatedAt");

CREATE INDEX IF NOT EXISTS "DiaDIncidencia_escalaAt_idx" ON "DiaDIncidencia"("escalaAt");

CREATE INDEX IF NOT EXISTS "DiaDIncidencia_mesaId_idx" ON "DiaDIncidencia"("mesaId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDIncidencia_creadaPerPersonaId_clientId_key" ON "DiaDIncidencia"("creadaPerPersonaId", "clientId");

CREATE INDEX IF NOT EXISTS "DiaDSollicitud_eleccioId_estat_nivellActual_idx" ON "DiaDSollicitud"("eleccioId", "estat", "nivellActual");

CREATE INDEX IF NOT EXISTS "DiaDSollicitud_eleccioId_updatedAt_idx" ON "DiaDSollicitud"("eleccioId", "updatedAt");

CREATE INDEX IF NOT EXISTS "DiaDSollicitud_escalaAt_idx" ON "DiaDSollicitud"("escalaAt");

CREATE INDEX IF NOT EXISTS "DiaDSollicitud_assignadaAId_idx" ON "DiaDSollicitud"("assignadaAId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDSollicitud_creadaPerPersonaId_clientId_key" ON "DiaDSollicitud"("creadaPerPersonaId", "clientId");

CREATE INDEX IF NOT EXISTS "DiaDMissatgeFil_sollicitudId_createdAt_idx" ON "DiaDMissatgeFil"("sollicitudId", "createdAt");

CREATE INDEX IF NOT EXISTS "DiaDMissatgeFil_incidenciaId_createdAt_idx" ON "DiaDMissatgeFil"("incidenciaId", "createdAt");

CREATE INDEX IF NOT EXISTS "DiaDEscalat_entitat_entitatId_idx" ON "DiaDEscalat"("entitat", "entitatId");

CREATE INDEX IF NOT EXISTS "DiaDFitxer_actaId_idx" ON "DiaDFitxer"("actaId");

CREATE INDEX IF NOT EXISTS "DiaDFitxer_incidenciaId_idx" ON "DiaDFitxer"("incidenciaId");

CREATE INDEX IF NOT EXISTS "DiaDActa_mesaId_estat_idx" ON "DiaDActa"("mesaId", "estat");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDActa_mesaId_clientId_key" ON "DiaDActa"("mesaId", "clientId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDRecompte_mesaId_font_key" ON "DiaDRecompte"("mesaId", "font");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDRecompteLinia_recompteId_candidaturaId_key" ON "DiaDRecompteLinia"("recompteId", "candidaturaId");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDParticipacio_mesaId_hora_key" ON "DiaDParticipacio"("mesaId", "hora");

CREATE INDEX IF NOT EXISTS "DiaDMissatge_eleccioId_createdAt_idx" ON "DiaDMissatge"("eleccioId", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "DiaDAlertaAck_eleccioId_clau_key" ON "DiaDAlertaAck"("eleccioId", "clau");

DO $$ BEGIN
  ALTER TABLE "DiaDCandidatura" ADD CONSTRAINT "DiaDCandidatura_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDColegi" ADD CONSTRAINT "DiaDColegi_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDMesa" ADD CONSTRAINT "DiaDMesa_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDMesa" ADD CONSTRAINT "DiaDMesa_colegiId_fkey" FOREIGN KEY ("colegiId") REFERENCES "DiaDColegi"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDPersona" ADD CONSTRAINT "DiaDPersona_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDAssignacio" ADD CONSTRAINT "DiaDAssignacio_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDAssignacio" ADD CONSTRAINT "DiaDAssignacio_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "DiaDPersona"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDAssignacio" ADD CONSTRAINT "DiaDAssignacio_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "DiaDMesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDAssignacio" ADD CONSTRAINT "DiaDAssignacio_colegiId_fkey" FOREIGN KEY ("colegiId") REFERENCES "DiaDColegi"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDCoordinacio" ADD CONSTRAINT "DiaDCoordinacio_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDCoordinacio" ADD CONSTRAINT "DiaDCoordinacio_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "DiaDPersona"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDAcces" ADD CONSTRAINT "DiaDAcces_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDAcces" ADD CONSTRAINT "DiaDAcces_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "DiaDPersona"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDSessio" ADD CONSTRAINT "DiaDSessio_accesId_fkey" FOREIGN KEY ("accesId") REFERENCES "DiaDAcces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDCheckin" ADD CONSTRAINT "DiaDCheckin_assignacioId_fkey" FOREIGN KEY ("assignacioId") REFERENCES "DiaDAssignacio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDCheckin" ADD CONSTRAINT "DiaDCheckin_personaId_fkey" FOREIGN KEY ("personaId") REFERENCES "DiaDPersona"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDChecklistResposta" ADD CONSTRAINT "DiaDChecklistResposta_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "DiaDMesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDIncidencia" ADD CONSTRAINT "DiaDIncidencia_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDIncidencia" ADD CONSTRAINT "DiaDIncidencia_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "DiaDMesa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDSollicitud" ADD CONSTRAINT "DiaDSollicitud_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDSollicitud" ADD CONSTRAINT "DiaDSollicitud_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "DiaDMesa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDMissatgeFil" ADD CONSTRAINT "DiaDMissatgeFil_sollicitudId_fkey" FOREIGN KEY ("sollicitudId") REFERENCES "DiaDSollicitud"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDMissatgeFil" ADD CONSTRAINT "DiaDMissatgeFil_incidenciaId_fkey" FOREIGN KEY ("incidenciaId") REFERENCES "DiaDIncidencia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDFitxer" ADD CONSTRAINT "DiaDFitxer_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDFitxer" ADD CONSTRAINT "DiaDFitxer_actaId_fkey" FOREIGN KEY ("actaId") REFERENCES "DiaDActa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDFitxer" ADD CONSTRAINT "DiaDFitxer_incidenciaId_fkey" FOREIGN KEY ("incidenciaId") REFERENCES "DiaDIncidencia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDActa" ADD CONSTRAINT "DiaDActa_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "DiaDMesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDRecompte" ADD CONSTRAINT "DiaDRecompte_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "DiaDMesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDRecompteLinia" ADD CONSTRAINT "DiaDRecompteLinia_recompteId_fkey" FOREIGN KEY ("recompteId") REFERENCES "DiaDRecompte"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDRecompteLinia" ADD CONSTRAINT "DiaDRecompteLinia_candidaturaId_fkey" FOREIGN KEY ("candidaturaId") REFERENCES "DiaDCandidatura"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDParticipacio" ADD CONSTRAINT "DiaDParticipacio_mesaId_fkey" FOREIGN KEY ("mesaId") REFERENCES "DiaDMesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDMissatge" ADD CONSTRAINT "DiaDMissatge_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDMissatgeLectura" ADD CONSTRAINT "DiaDMissatgeLectura_missatgeId_fkey" FOREIGN KEY ("missatgeId") REFERENCES "DiaDMissatge"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "DiaDAlertaAck" ADD CONSTRAINT "DiaDAlertaAck_eleccioId_fkey" FOREIGN KEY ("eleccioId") REFERENCES "DiaDEleccio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Camps afegits durant la implementació del backend (idempotent)
ALTER TABLE "DiaDEleccio" ADD COLUMN IF NOT EXISTS "horesAvanc" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "DiaDEleccio" ADD COLUMN IF NOT EXISTS "configAlertes" JSONB;
ALTER TABLE "DiaDEleccio" ADD COLUMN IF NOT EXISTS "configMunicipis" JSONB;
ALTER TABLE "DiaDFitxer" ADD COLUMN IF NOT EXISTS "sha256Original" TEXT;
ALTER TABLE "DiaDFitxer" ADD COLUMN IF NOT EXISTS "tipusDocument" TEXT;
ALTER TABLE "DiaDActa" ADD COLUMN IF NOT EXISTS "validacions" JSONB;


-- Mesa preferida (importació amb el termini d'interventors tancat)
ALTER TABLE "DiaDPersona" ADD COLUMN IF NOT EXISTS "mesaPreferidaId" TEXT;
