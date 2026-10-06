-- Categoria d'usuari MASTER (per sobre d'ADMIN) i impersonació.
-- Idempotent: es pot executar diverses vegades.
--
-- El valor nou de l'enum s'afegeix en una migració a part de l'UPDATE que
-- l'assigna (20261021100100_master_bootstrap): PostgreSQL no permet fer servir
-- un valor d'enum dins la mateixa transacció en què s'ha creat.

ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'MASTER';

-- Estat autoritatiu de la impersonació, per login (UserSession del MASTER)
ALTER TABLE "UserSession" ADD COLUMN IF NOT EXISTS "impersonantUserId" TEXT;
ALTER TABLE "UserSession" ADD COLUMN IF NOT EXISTS "impersonacioIniciAt" TIMESTAMP(3);
ALTER TABLE "UserSession" ADD COLUMN IF NOT EXISTS "impersonacioExpiraAt" TIMESTAMP(3);
