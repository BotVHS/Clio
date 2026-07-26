-- CreateEnum
CREATE TYPE "PermissionLevel" AS ENUM ('NONE', 'VIEW', 'EDIT');

-- CreateTable UserPermission
CREATE TABLE "UserPermission" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "level" "PermissionLevel" NOT NULL,
    CONSTRAINT "UserPermission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "UserPermission_userId_key_key" ON "UserPermission"("userId", "key");
CREATE INDEX "UserPermission_userId_idx" ON "UserPermission"("userId");

-- AddForeignKey
ALTER TABLE "UserPermission" ADD CONSTRAINT "UserPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Migració de dades: converteix els permisos antics de mòdul (ocult) al nou sistema
INSERT INTO "UserPermission" ("id", "userId", "key", "level")
SELECT 'perm_' || md5(random()::text || clock_timestamp()::text), "userId", "module", 'NONE'::"PermissionLevel"
FROM "UserModulePermission"
WHERE "visible" = false
ON CONFLICT ("userId", "key") DO NOTHING;
