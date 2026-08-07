// Observabilitat de producció (GlitchTip, compatible amb el protocol Sentry).
// Sense GLITCHTIP_DSN configurat, Sentry.init no s'activa — dev i instal·lacions
// sense GlitchTip no es trenquen.
import * as Sentry from "@sentry/nextjs";

const dsn = process.env.GLITCHTIP_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    tracesSampleRate: 0.1,
  });
}
