CREATE TYPE IF NOT EXISTS "LogOutcome" AS ENUM ('SUCCESS', 'FAILURE', 'ERROR');
CREATE TYPE IF NOT EXISTS "LogSeverity" AS ENUM ('DEBUG', 'INFO', 'WARN', 'ERROR', 'CRITICAL');
CREATE TYPE IF NOT EXISTS "AlertColor" AS ENUM ('YELLOW', 'GREEN', 'RED', 'BLUE');
CREATE TYPE IF NOT EXISTS "AlertType" AS ENUM ('BANNER', 'MODAL', 'TOAST');
CREATE TYPE IF NOT EXISTS "AlertTarget" AS ENUM ('ALL', 'SPECIFIC');
CREATE TYPE IF NOT EXISTS "AlertFrequency" AS ENUM ('ONCE', 'ALWAYS', 'SCHEDULED');
CREATE TYPE IF NOT EXISTS "PlataformaSocial" AS ENUM ('TIKTOK', 'TWITTER', 'INSTAGRAM');
CREATE TYPE IF NOT EXISTS "SentimentPost" AS ENUM ('POSITIU', 'NEGATIU', 'NEUTRE', 'MIXT');
CREATE TYPE IF NOT EXISTS "AnalisiEstat" AS ENUM ('PENDENT', 'PROCESSANT', 'COMPLETAT', 'ERROR');
CREATE TYPE IF NOT EXISTS "DriveNodeType" AS ENUM ('FITXER', 'CARPETA');
CREATE TYPE IF NOT EXISTS "DriveProcessingEstat" AS ENUM ('NO_PROCESSAT', 'PROCESSANT', 'PROCESSAT', 'ERROR');
CREATE TYPE IF NOT EXISTS "DriveShareTipus" AS ENUM ('PUBLIC', 'USER');

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "userId" TEXT, "userEmail" TEXT, "sessionId" TEXT,
  "action" TEXT NOT NULL, "resource" TEXT NOT NULL, "resourceId" TEXT,
  "details" JSONB, "ipAddress" TEXT, "userAgent" TEXT,
  "outcome" "LogOutcome" NOT NULL DEFAULT 'SUCCESS',
  "severity" "LogSeverity" NOT NULL DEFAULT 'INFO'
);
CREATE INDEX IF NOT EXISTS "AuditLog_timestamp_idx" ON "AuditLog"("timestamp" DESC);
CREATE INDEX IF NOT EXISTS "AuditLog_userId_idx" ON "AuditLog"("userId");
CREATE INDEX IF NOT EXISTS "AuditLog_action_idx" ON "AuditLog"("action");
CREATE INDEX IF NOT EXISTS "AuditLog_resource_idx" ON "AuditLog"("resource");
CREATE INDEX IF NOT EXISTS "AuditLog_outcome_idx" ON "AuditLog"("outcome");
CREATE INDEX IF NOT EXISTS "AuditLog_severity_idx" ON "AuditLog"("severity");
CREATE INDEX IF NOT EXISTS "AuditLog_userEmail_idx" ON "AuditLog"("userEmail");

CREATE TABLE IF NOT EXISTS "CercaIAQuery" (
  "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL,
  "query" TEXT NOT NULL, "answer" TEXT NOT NULL, "hits" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CercaIAQuery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "CercaIAQuery_userId_idx" ON "CercaIAQuery"("userId");

CREATE TABLE IF NOT EXISTS "UserModulePermission" (
  "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL,
  "module" TEXT NOT NULL, "visible" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "UserModulePermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "UserModulePermission_userId_module_key" ON "UserModulePermission"("userId", "module");
CREATE INDEX IF NOT EXISTS "UserModulePermission_userId_idx" ON "UserModulePermission"("userId");

CREATE TABLE IF NOT EXISTS "Alert" (
  "id" TEXT NOT NULL PRIMARY KEY, "title" TEXT NOT NULL, "message" TEXT NOT NULL,
  "color" "AlertColor" NOT NULL DEFAULT 'YELLOW', "type" "AlertType" NOT NULL DEFAULT 'BANNER',
  "target" "AlertTarget" NOT NULL DEFAULT 'ALL', "targetUsers" TEXT[] NOT NULL DEFAULT '{}',
  "frequency" "AlertFrequency" NOT NULL DEFAULT 'ONCE',
  "showFrom" TIMESTAMP(3), "showUntil" TIMESTAMP(3),
  "active" BOOLEAN NOT NULL DEFAULT true, "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "Alert_active_idx" ON "Alert"("active");
CREATE INDEX IF NOT EXISTS "Alert_createdAt_idx" ON "Alert"("createdAt" DESC);

CREATE TABLE IF NOT EXISTS "AlertDismissal" (
  "id" TEXT NOT NULL PRIMARY KEY, "alertId" TEXT NOT NULL, "userId" TEXT NOT NULL,
  "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AlertDismissal_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "AlertDismissal_alertId_userId_key" ON "AlertDismissal"("alertId", "userId");
CREATE INDEX IF NOT EXISTS "AlertDismissal_userId_idx" ON "AlertDismissal"("userId");

CREATE TABLE IF NOT EXISTS "ParlamentPerson" (
  "id" TEXT NOT NULL PRIMARY KEY, "nom" TEXT NOT NULL,
  "codiPersona" TEXT NOT NULL, "nomCerca" TEXT NOT NULL DEFAULT '',
  "actiu" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "ParlamentPerson_codiPersona_key" ON "ParlamentPerson"("codiPersona");

CREATE TABLE IF NOT EXISTS "CompteSocial" (
  "id" TEXT NOT NULL PRIMARY KEY, "nom" TEXT NOT NULL,
  "plataforma" "PlataformaSocial" NOT NULL, "handle" TEXT NOT NULL,
  "urlPerfil" TEXT, "actiu" BOOLEAN NOT NULL DEFAULT true,
  "creatPer" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "CompteSocial_plataforma_handle_key" ON "CompteSocial"("plataforma", "handle");

CREATE TABLE IF NOT EXISTS "PostSocial" (
  "id" TEXT NOT NULL PRIMARY KEY, "compteId" TEXT NOT NULL,
  "registratPer" TEXT NOT NULL, "dataPublicacio" TIMESTAMP(3) NOT NULL,
  "textPost" TEXT, "imatgesUrl" TEXT[] NOT NULL DEFAULT '{}',
  "videoUrl" TEXT, "metadades" JSONB,
  "analisiEstat" "AnalisiEstat" NOT NULL DEFAULT 'PENDENT',
  "descripcioImatgesIA" TEXT, "resumIA" TEXT,
  "esCritic" BOOLEAN NOT NULL DEFAULT false, "justificacioCritic" TEXT,
  "sentiment" "SentimentPost", "sentimentScore" DOUBLE PRECISION,
  "temesIA" TEXT[] NOT NULL DEFAULT '{}', "modelIA" TEXT,
  "analisiAt" TIMESTAMP(3), "analisiError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostSocial_compteId_fkey" FOREIGN KEY ("compteId") REFERENCES "CompteSocial"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "PostSocial_compteId_idx" ON "PostSocial"("compteId");
CREATE INDEX IF NOT EXISTS "PostSocial_analisiEstat_idx" ON "PostSocial"("analisiEstat");

CREATE TABLE IF NOT EXISTS "DriveNode" (
  "id" TEXT NOT NULL PRIMARY KEY, "nom" TEXT NOT NULL,
  "tipus" "DriveNodeType" NOT NULL, "ownerId" TEXT,
  "esCompartit" BOOLEAN NOT NULL DEFAULT false, "parentId" TEXT,
  "mimetype" TEXT, "mida" BIGINT, "rutaFisica" TEXT, "thumbPath" TEXT,
  "tags" TEXT[] NOT NULL DEFAULT '{}',
  "estelat" BOOLEAN NOT NULL DEFAULT false,
  "eliminat" BOOLEAN NOT NULL DEFAULT false, "eliminatAt" TIMESTAMP(3),
  "textExtret" TEXT, "resumIA" TEXT, "paraulesClauIA" TEXT[] NOT NULL DEFAULT '{}',
  "embedding" JSONB,
  "processatIA" "DriveProcessingEstat" NOT NULL DEFAULT 'NO_PROCESSAT',
  "processatIAAt" TIMESTAMP(3), "modelIA" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DriveNode_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id"),
  CONSTRAINT "DriveNode_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "DriveNode_ownerId_idx" ON "DriveNode"("ownerId");
CREATE INDEX IF NOT EXISTS "DriveNode_parentId_idx" ON "DriveNode"("parentId");
CREATE INDEX IF NOT EXISTS "DriveNode_eliminat_idx" ON "DriveNode"("eliminat");
CREATE INDEX IF NOT EXISTS "DriveNode_estelat_idx" ON "DriveNode"("estelat");
CREATE INDEX IF NOT EXISTS "DriveNode_esCompartit_idx" ON "DriveNode"("esCompartit");
CREATE INDEX IF NOT EXISTS "DriveNode_processatIA_idx" ON "DriveNode"("processatIA");
CREATE INDEX IF NOT EXISTS "DriveNode_updatedAt_idx" ON "DriveNode"("updatedAt" DESC);

CREATE TABLE IF NOT EXISTS "DriveVersion" (
  "id" TEXT NOT NULL PRIMARY KEY, "nodeId" TEXT NOT NULL,
  "versio" INTEGER NOT NULL, "rutaFisica" TEXT NOT NULL,
  "mida" BIGINT NOT NULL, "creatPer" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DriveVersion_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "DriveVersion_nodeId_idx" ON "DriveVersion"("nodeId");

CREATE TABLE IF NOT EXISTS "DriveComentari" (
  "id" TEXT NOT NULL PRIMARY KEY, "nodeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL, "text" TEXT NOT NULL, "resumIA" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DriveComentari_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE,
  CONSTRAINT "DriveComentari_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id")
);
CREATE INDEX IF NOT EXISTS "DriveComentari_nodeId_idx" ON "DriveComentari"("nodeId");
CREATE INDEX IF NOT EXISTS "DriveComentari_userId_idx" ON "DriveComentari"("userId");

CREATE TABLE IF NOT EXISTS "DriveQuota" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL UNIQUE,
  "limitBytes" BIGINT NOT NULL DEFAULT 107374182400,
  "usedBytes" BIGINT NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DriveQuota_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "DriveShare" (
  "id" TEXT NOT NULL PRIMARY KEY, "nodeId" TEXT NOT NULL,
  "tipus" "DriveShareTipus" NOT NULL, "userId" TEXT,
  "token" TEXT UNIQUE DEFAULT gen_random_uuid()::text,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DriveShare_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE,
  CONSTRAINT "DriveShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "DriveShare_nodeId_userId_key" ON "DriveShare"("nodeId", "userId");
CREATE INDEX IF NOT EXISTS "DriveShare_nodeId_idx" ON "DriveShare"("nodeId");
CREATE INDEX IF NOT EXISTS "DriveShare_token_idx" ON "DriveShare"("token");

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;
