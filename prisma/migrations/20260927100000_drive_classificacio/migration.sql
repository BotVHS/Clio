-- Drive: etiquetes de confidencialitat + xifratge en repòs de les versions.
-- Idempotent (es pot tornar a aplicar sense errors).

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "Classificacio" AS ENUM ('PUBLIC', 'INTERN', 'CONFIDENCIAL', 'SECRET');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- AlterTable: null = hereta de la carpeta pare (per defecte INTERN)
ALTER TABLE "DriveNode" ADD COLUMN IF NOT EXISTS "classificacio" "Classificacio";

-- AlterTable: metadades de xifratge de la còpia de cada versió (null = en clar)
ALTER TABLE "DriveVersion" ADD COLUMN IF NOT EXISTS "encryptedFileKey" TEXT;
ALTER TABLE "DriveVersion" ADD COLUMN IF NOT EXISTS "encryptionIV" TEXT;
ALTER TABLE "DriveVersion" ADD COLUMN IF NOT EXISTS "encryptionAuthTag" TEXT;
