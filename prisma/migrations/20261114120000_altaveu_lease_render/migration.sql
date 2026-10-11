-- Altaveu · represa de la cua: lease per procés dels renders (lib/altaveu/cua.ts).
-- Un procés que arrenca no torna a encuar un render que un altre procés viu està fent.
ALTER TABLE "VideoExport" ADD COLUMN IF NOT EXISTS "procesId" TEXT;
ALTER TABLE "VideoExport" ADD COLUMN IF NOT EXISTS "leaseFins" TIMESTAMP(3);
