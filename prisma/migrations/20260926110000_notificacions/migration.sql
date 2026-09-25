-- Notificacions per usuari (menció, compartició, comentari, pujada, sistema).
-- Idempotent (IF [NOT] EXISTS / DO ... EXCEPTION): es pot tornar a executar
-- sense errors encara que la BD s'hagi sincronitzat abans amb `db push`.

-- ─── Enum ─────────────────────────────────────────────────────────────────────

-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "NotificacioTipus" AS ENUM ('DRIVE_MENCIO', 'DRIVE_COMPARTIT', 'DRIVE_COMENTARI', 'DRIVE_PUJADA', 'SISTEMA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─── Notificacio ──────────────────────────────────────────────────────────────

-- CreateTable
CREATE TABLE IF NOT EXISTS "Notificacio" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipus" "NotificacioTipus" NOT NULL,
    "titol" TEXT NOT NULL,
    "cos" TEXT,
    "url" TEXT,
    "entitatId" TEXT,
    "actorId" TEXT,
    "llegida" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notificacio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Notificacio_userId_llegida_createdAt_idx" ON "Notificacio"("userId", "llegida", "createdAt");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Notificacio" ADD CONSTRAINT "Notificacio_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "Notificacio" ADD CONSTRAINT "Notificacio_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
