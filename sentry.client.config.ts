// Observabilitat al navegador. Necessita una clau NEXT_PUBLIC_ perquè el DSN
// s'inclou al bundle client (és una clau pública per disseny — no dona accés
// d'escriptura/lectura a res més que enviar events d'error).
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.NEXT_PUBLIC_GLITCHTIP_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
  });
}
