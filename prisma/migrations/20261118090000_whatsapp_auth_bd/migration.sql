-- WhatsApp: estat d'autenticació de Baileys a la BD (lib/whatsapp-auth/estat-bd.ts) en
-- lloc dels fitxers de useMultiFileAuthState (desenes de milers de pre-key-*,
-- session-*, lid-mapping-*… a whatsapp-storage). L'estat antic s'importa
-- automàticament en arrencar (lib/whatsapp-auth/migracio.ts). Idempotent.

CREATE TABLE IF NOT EXISTS "WhatsAppAuthClau" (
    "tipus" TEXT NOT NULL,
    "clauId" TEXT NOT NULL,
    "valor" TEXT NOT NULL,
    "actualitzatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsAppAuthClau_pkey" PRIMARY KEY ("tipus", "clauId")
);
