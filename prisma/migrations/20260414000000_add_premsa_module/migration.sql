-- ─── Premsa / Monitor de Notícies ────────────────────────────────────────────

-- Enum PeriodicStatus
CREATE TYPE "PeriodicStatus" AS ENUM ('OK', 'ERROR', 'PENDENT');

-- Taula Periodic
CREATE TABLE "Periodic" (
    "id"          TEXT NOT NULL,
    "nom"         TEXT NOT NULL,
    "zona"        TEXT NOT NULL,
    "url"         TEXT NOT NULL,
    "rssUrl"      TEXT,
    "idioma"      TEXT NOT NULL DEFAULT 'ca',
    "categoria"   TEXT NOT NULL DEFAULT 'general',
    "actiu"       BOOLEAN NOT NULL DEFAULT true,
    "status"      "PeriodicStatus" NOT NULL DEFAULT 'PENDENT',
    "lastCheckAt" TIMESTAMP(3),
    "lastOkAt"    TIMESTAMP(3),
    "errorMsg"    TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Periodic_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Periodic_actiu_idx" ON "Periodic"("actiu");
CREATE INDEX "Periodic_status_idx" ON "Periodic"("status");

-- Taula Noticia
CREATE TABLE "Noticia" (
    "id"             TEXT NOT NULL,
    "periodicId"     TEXT NOT NULL,
    "titol"          TEXT NOT NULL,
    "resum"          TEXT,
    "contingut"      TEXT,
    "url"            TEXT NOT NULL,
    "autor"          TEXT,
    "publicatAt"     TIMESTAMP(3) NOT NULL,
    "imatgeUrl"      TEXT,
    "resumIA"        TEXT,
    "temes"          TEXT[] DEFAULT ARRAY[]::TEXT[],
    "embedding"      JSONB,
    "embeddingModel" TEXT,
    "processatIA"    "AnalisiEstat" NOT NULL DEFAULT 'PENDENT',
    "processatIAAt"  TIMESTAMP(3),
    "analisiError"   TEXT,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Noticia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Noticia_url_key" ON "Noticia"("url");
CREATE INDEX "Noticia_periodicId_idx" ON "Noticia"("periodicId");
CREATE INDEX "Noticia_publicatAt_idx" ON "Noticia"("publicatAt" DESC);
CREATE INDEX "Noticia_processatIA_idx" ON "Noticia"("processatIA");
CREATE INDEX "Noticia_createdAt_idx" ON "Noticia"("createdAt" DESC);

ALTER TABLE "Noticia" ADD CONSTRAINT "Noticia_periodicId_fkey"
    FOREIGN KEY ("periodicId") REFERENCES "Periodic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Taula TermeMonitoratge
CREATE TABLE "TermeMonitoratge" (
    "id"        TEXT NOT NULL,
    "userId"    TEXT NOT NULL,
    "terme"     TEXT NOT NULL,
    "actiu"     BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TermeMonitoratge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TermeMonitoratge_userId_idx" ON "TermeMonitoratge"("userId");
CREATE INDEX "TermeMonitoratge_actiu_idx" ON "TermeMonitoratge"("actiu");

ALTER TABLE "TermeMonitoratge" ADD CONSTRAINT "TermeMonitoratge_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Taula AlertaNoticia
CREATE TABLE "AlertaNoticia" (
    "id"        TEXT NOT NULL,
    "userId"    TEXT NOT NULL,
    "noticiaId" TEXT NOT NULL,
    "termeId"   TEXT NOT NULL,
    "llegida"   BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertaNoticia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AlertaNoticia_userId_noticiaId_termeId_key"
    ON "AlertaNoticia"("userId", "noticiaId", "termeId");
CREATE INDEX "AlertaNoticia_userId_idx" ON "AlertaNoticia"("userId");
CREATE INDEX "AlertaNoticia_llegida_idx" ON "AlertaNoticia"("llegida");
CREATE INDEX "AlertaNoticia_createdAt_idx" ON "AlertaNoticia"("createdAt" DESC);

ALTER TABLE "AlertaNoticia" ADD CONSTRAINT "AlertaNoticia_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AlertaNoticia" ADD CONSTRAINT "AlertaNoticia_noticiaId_fkey"
    FOREIGN KEY ("noticiaId") REFERENCES "Noticia"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AlertaNoticia" ADD CONSTRAINT "AlertaNoticia_termeId_fkey"
    FOREIGN KEY ("termeId") REFERENCES "TermeMonitoratge"("id") ON DELETE CASCADE ON UPDATE CASCADE;
