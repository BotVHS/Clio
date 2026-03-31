-- Elimina la foreign key de AuditLog.userId per evitar violacions de constraint
-- quan el JWT té un ID d'usuari que ja no existeix a la BD.
-- El camp userEmail (desnormalitzat) és la font de veritat per a la identificació.
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "AuditLog_userId_fkey";
