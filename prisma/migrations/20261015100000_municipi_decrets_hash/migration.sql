-- Decrets: empremta del contingut per detectar duplicats en importar.
ALTER TABLE "MunicipiDecret" ADD COLUMN IF NOT EXISTS "contingutHash" TEXT;

-- Empremta dels decrets existents amb text (mateixa normalització que
-- lib/municipi-decrets-duplicats.ts). Els que no tenen text es queden sense
-- empremta: no es pot recalcular la dels bytes perquè el fitxer no es desa.
UPDATE "MunicipiDecret"
SET "contingutHash" = encode(sha256(convert_to(btrim(regexp_replace("contingut", '[ \t\n\r\f\v]+', ' ', 'g'), ' '), 'UTF8')), 'hex')
WHERE "contingutHash" IS NULL
  AND "contingut" IS NOT NULL
  AND btrim(regexp_replace("contingut", '[ \t\n\r\f\v]+', ' ', 'g'), ' ') <> '';

-- No és UNIQUE: hi pot haver duplicats ja importats (es poden esborrar des de la llista).
CREATE INDEX IF NOT EXISTS "MunicipiDecret_espaiId_contingutHash_idx" ON "MunicipiDecret"("espaiId", "contingutHash");
