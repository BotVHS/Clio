-- Assigna la categoria MASTER al compte del responsable de la plataforma.
-- Idempotent: si l'usuari no existeix no fa res; si ja és MASTER, tampoc.
-- Un MASTER té accés a tot: mai restringit a MCP ni a municipis.
-- (Altres MASTER: des de la Consola Master, o amb la variable MASTER_EMAILS en
-- iniciar sessió — vegeu lib/roles.ts i lib/auth.ts.)

UPDATE "User"
SET "role" = 'MASTER', "mcpOnly" = false, "municipiOnly" = false
WHERE lower("email") = 'xlbert@proton.me'
  AND ("role" <> 'MASTER' OR "mcpOnly" OR "municipiOnly");
