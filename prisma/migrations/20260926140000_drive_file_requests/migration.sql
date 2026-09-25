-- Drive: sol·licituds de fitxers (enllaços PUBLIC amb permís NOMES_PUJADA).
-- Idempotent: l'enum DriveSharePermis i la columna "permis" es van crear fora de
-- les migracions (db push), així que no es pot donar per fet l'estat exacte.
--
-- Sobre ALTER TYPE ... ADD VALUE i transaccions:
--   `prisma migrate deploy` envia tot aquest fitxer com una sola cadena
--   multi-sentència, que PostgreSQL executa dins una transacció implícita
--   (per això CREATE INDEX CONCURRENTLY falla a les migracions: vegeu
--   docker-entrypoint.sh). Des de PostgreSQL 12, ADD VALUE s'hi pot executar
--   amb una condició: el valor nou NO es pot fer servir dins la mateixa
--   transacció ("unsafe use of new value"). Per això aquesta migració no
--   l'utilitza enlloc (cap DEFAULT, UPDATE ni CHECK amb 'NOMES_PUJADA'), i el
--   CREATE TYPE de sota només crea els valors antics. Producció: postgres:16.
--   Amb PostgreSQL < 12 caldria executar l'ALTER TYPE a mà, fora de
--   transacció, i després `prisma migrate resolve --applied 20260926140000_drive_file_requests`.

-- Enum (només si no existeix: les instal·lacions creades amb db push ja el tenen)
DO $$ BEGIN
  CREATE TYPE "DriveSharePermis" AS ENUM ('LECTURA', 'ESCRIPTURA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "DriveSharePermis" ADD VALUE IF NOT EXISTS 'NOMES_PUJADA';

-- Columna de permís (ja existeix a producció: no-op)
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "permis" "DriveSharePermis" NOT NULL DEFAULT 'ESCRIPTURA';

-- Camps de la sol·licitud de fitxers
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "maxBytes" BIGINT;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "maxFitxers" INTEGER;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "usos" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "bytesRebuts" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "DriveShare" ADD COLUMN IF NOT EXISTS "missatge" TEXT;
