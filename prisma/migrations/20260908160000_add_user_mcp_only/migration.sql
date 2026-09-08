-- AlterTable: User — compte restringit a l'accés extern per IA (MCP)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mcpOnly" BOOLEAN NOT NULL DEFAULT false;
