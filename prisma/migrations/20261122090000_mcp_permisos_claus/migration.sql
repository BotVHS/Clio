-- Abast de les claus MCP: àmbits (lectura/escriptura) i municipis permesos
-- (lib/mcp-permisos.ts). NULL = accés complet (claus anteriors, com fins ara).
ALTER TABLE "McpApiKey" ADD COLUMN IF NOT EXISTS "permisos" JSONB;
-- Caducitat opcional de la clau
ALTER TABLE "McpApiKey" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
-- Data de l'última modificació dels permisos
ALTER TABLE "McpApiKey" ADD COLUMN IF NOT EXISTS "permisosAt" TIMESTAMP(3);
