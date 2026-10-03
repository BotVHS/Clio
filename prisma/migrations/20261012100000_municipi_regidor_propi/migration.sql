-- Regidors «dels nostres» (p. ex. no adscrits del nostre espai polític) per a l'anàlisi IA.
ALTER TABLE "MunicipiRegidor" ADD COLUMN IF NOT EXISTS "propi" BOOLEAN NOT NULL DEFAULT false;
