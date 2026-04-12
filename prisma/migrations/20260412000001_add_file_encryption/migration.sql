-- SEC-002: Add file encryption fields for AES-256-GCM encryption
ALTER TABLE "DriveNode" ADD COLUMN "encryptedFileKey" TEXT;
ALTER TABLE "DriveNode" ADD COLUMN "encryptionIV" TEXT;
ALTER TABLE "DriveNode" ADD COLUMN "encryptionAuthTag" TEXT;
