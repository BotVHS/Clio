-- Altaveu · rendiment (docs/altaveu/rendiment.md): la llista i el detall de
-- projectes demanen la darrera exportació FINAL de cada projecte (idempotent)
CREATE INDEX IF NOT EXISTS "VideoExport_projecteId_tipus_createdAt_idx" ON "VideoExport"("projecteId", "tipus", "createdAt");
