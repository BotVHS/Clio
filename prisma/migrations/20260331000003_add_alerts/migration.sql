-- CreateEnum
CREATE TYPE "AlertColor" AS ENUM ('YELLOW', 'GREEN', 'RED', 'BLUE');

-- CreateEnum
CREATE TYPE "AlertType" AS ENUM ('BANNER', 'MODAL', 'TOAST');

-- CreateEnum
CREATE TYPE "AlertTarget" AS ENUM ('ALL', 'SPECIFIC');

-- CreateEnum
CREATE TYPE "AlertFrequency" AS ENUM ('ONCE', 'ALWAYS', 'SCHEDULED');

-- CreateTable
CREATE TABLE "Alert" (
    "id"          TEXT NOT NULL,
    "title"       TEXT NOT NULL,
    "message"     TEXT NOT NULL,
    "color"       "AlertColor"     NOT NULL DEFAULT 'YELLOW',
    "type"        "AlertType"      NOT NULL DEFAULT 'BANNER',
    "target"      "AlertTarget"    NOT NULL DEFAULT 'ALL',
    "targetUsers" TEXT[]           NOT NULL DEFAULT ARRAY[]::TEXT[],
    "frequency"   "AlertFrequency" NOT NULL DEFAULT 'ONCE',
    "showFrom"    TIMESTAMP(3),
    "showUntil"   TIMESTAMP(3),
    "active"      BOOLEAN NOT NULL DEFAULT true,
    "createdBy"   TEXT NOT NULL,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertDismissal" (
    "id"      TEXT NOT NULL,
    "alertId" TEXT NOT NULL,
    "userId"  TEXT NOT NULL,
    "seenAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertDismissal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Alert_active_idx"     ON "Alert"("active");
CREATE INDEX "Alert_showFrom_idx"   ON "Alert"("showFrom");
CREATE INDEX "Alert_showUntil_idx"  ON "Alert"("showUntil");
CREATE INDEX "Alert_createdAt_idx"  ON "Alert"("createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "AlertDismissal_alertId_userId_key" ON "AlertDismissal"("alertId", "userId");
CREATE INDEX "AlertDismissal_userId_idx" ON "AlertDismissal"("userId");

-- AddForeignKey
ALTER TABLE "AlertDismissal" ADD CONSTRAINT "AlertDismissal_alertId_fkey"
    FOREIGN KEY ("alertId") REFERENCES "Alert"("id") ON DELETE CASCADE ON UPDATE CASCADE;
