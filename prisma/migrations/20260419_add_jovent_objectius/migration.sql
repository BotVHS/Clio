-- CreateTable
CREATE TABLE "JoventObjectiu" (
    "id"              TEXT NOT NULL,
    "territori"       "TerritoriJovent",
    "totalActius"     INTEGER NOT NULL DEFAULT 0,
    "moltActius"      INTEGER NOT NULL DEFAULT 0,
    "altesPerMes"     INTEGER NOT NULL DEFAULT 0,
    "maxSuperenEdat"  INTEGER NOT NULL DEFAULT 0,
    "updatedAt"       TIMESTAMP(3) NOT NULL,
    "updatedByUserId" TEXT,

    CONSTRAINT "JoventObjectiu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "JoventObjectiu_territori_key" ON "JoventObjectiu"("territori");

-- CreateIndex
CREATE INDEX "JoventObjectiu_territori_idx" ON "JoventObjectiu"("territori");

-- Seed default rows: one global (null) + one per territory
INSERT INTO "JoventObjectiu" ("id", "territori", "totalActius", "moltActius", "altesPerMes", "maxSuperenEdat", "updatedAt")
VALUES
  (gen_random_uuid()::text, NULL,         0, 0, 0, 0, now()),
  (gen_random_uuid()::text, 'BCN',        0, 0, 0, 0, now()),
  (gen_random_uuid()::text, 'CENTRAL',    0, 0, 0, 0, now()),
  (gen_random_uuid()::text, 'GIRONA',     0, 0, 0, 0, now()),
  (gen_random_uuid()::text, 'TARRAGONA',  0, 0, 0, 0, now()),
  (gen_random_uuid()::text, 'EBRE',       0, 0, 0, 0, now()),
  (gen_random_uuid()::text, 'PONENT',     0, 0, 0, 0, now()),
  (gen_random_uuid()::text, 'PIRINEU',    0, 0, 0, 0, now());
