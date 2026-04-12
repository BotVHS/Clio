-- DriveNode: add UNIQUE constraint on rutaFisica to prevent duplicate physical paths
-- and composite index on (ownerId, parentId) for combined query performance

-- Create unique index (if some rows have duplicate rutaFisica this will fail and needs
-- manual deduplication first; run: SELECT rutaFisica, COUNT(*) FROM "DriveNode"
-- WHERE "rutaFisica" IS NOT NULL GROUP BY "rutaFisica" HAVING COUNT(*) > 1)
CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "DriveNode_rutaFisica_key"
  ON "DriveNode"("rutaFisica")
  WHERE "rutaFisica" IS NOT NULL;

-- Composite index for queries filtered by both ownerId and parentId
CREATE INDEX CONCURRENTLY IF NOT EXISTS "DriveNode_ownerId_parentId_idx"
  ON "DriveNode"("ownerId", "parentId");
