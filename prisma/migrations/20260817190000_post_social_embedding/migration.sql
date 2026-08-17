-- AlterTable: PostSocial — embedding semàntic per a la cerca universal i l'MCP
ALTER TABLE "PostSocial" ADD COLUMN IF NOT EXISTS "embedding" JSONB;
ALTER TABLE "PostSocial" ADD COLUMN IF NOT EXISTS "embeddingModel" TEXT;
ALTER TABLE "PostSocial" ADD COLUMN IF NOT EXISTS "embeddingAt" TIMESTAMP(3);
