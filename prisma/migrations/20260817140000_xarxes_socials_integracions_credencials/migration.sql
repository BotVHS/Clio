-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "XarxaSocialIntegracio" AS ENUM ('TWITTER', 'TELEGRAM');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "XarxaSocialCredencial" (
    "plataforma" "XarxaSocialIntegracio" NOT NULL,
    "usernameEnc" TEXT,
    "passwordEnc" TEXT,
    "emailEnc" TEXT,
    "tokenEnc" TEXT,
    "actiu" BOOLEAN NOT NULL DEFAULT false,
    "verificatOk" BOOLEAN,
    "verificatError" TEXT,
    "verificatAt" TIMESTAMP(3),
    "actualitzatPer" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "XarxaSocialCredencial_pkey" PRIMARY KEY ("plataforma")
);
