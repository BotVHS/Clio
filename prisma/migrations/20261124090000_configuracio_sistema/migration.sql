-- Configuració global editable des d'Admin → Sistema (servidor local de GPU, etc.)
CREATE TABLE "ConfiguracioSistema" (
    "clau" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "actualitzatPerId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfiguracioSistema_pkey" PRIMARY KEY ("clau")
);
