-- Afegeix camps per emmagatzemar embeddings de text a les intervencions
ALTER TABLE "Intervencio"
  ADD COLUMN IF NOT EXISTS "embedding"       JSONB,
  ADD COLUMN IF NOT EXISTS "embeddingModel"  TEXT,
  ADD COLUMN IF NOT EXISTS "embeddingAt"     TIMESTAMP(3);

-- Índex parcial per trobar ràpidament les intervencions sense embedding
CREATE INDEX IF NOT EXISTS "Intervencio_embedding_null_idx"
  ON "Intervencio" ("id")
  WHERE "embedding" IS NULL;
