-- Drive: fragments (chunks) del text extret amb embedding, per a preguntes i
-- respostes sobre carpetes (RAG). Idempotent (IF NOT EXISTS / duplicate_object).

-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveChunk" (
    "id" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "idx" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "embedding" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DriveChunk_nodeId_idx_key" ON "DriveChunk"("nodeId", "idx");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveChunk_nodeId_idx" ON "DriveChunk"("nodeId");

-- AddForeignKey (la purga del node esborra els seus chunks per cascade)
DO $$ BEGIN
  ALTER TABLE "DriveChunk" ADD CONSTRAINT "DriveChunk_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "DriveNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
