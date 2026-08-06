-- ISO/IEC 27001:2022 A.8.15 — protecció dels registres d'auditoria contra manipulació.
-- Cada entrada es signa amb HMAC-SHA256 i s'encadena amb la signatura de l'anterior.
ALTER TABLE "AuditLog" ADD COLUMN "signature" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "previousSignature" TEXT;
