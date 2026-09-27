/**
 * Hook d'instrumentació de Next.js — s'executa un cop en arrencar el servidor.
 * La lògica exclusiva de Node (validació d'entorn, índexs de Meilisearch, cua
 * de feines i crons) viu a instrumentation-node.ts.
 */
export async function register() {
  // Observabilitat (GlitchTip) — s'inicialitza per a cada runtime on Next.js
  // executa codi de servidor (nodejs i edge/middleware).
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config");
  } else if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }

  // La resta d'aquest hook (crons, cua de feines, validació d'entorn) només
  // s'executa al runtime Node.js. Es carrega des d'un mòdul separat amb un
  // import normal (sense webpackIgnore): webpack elimina aquesta branca al
  // bundle edge i compila instrumentation-node.ts només per al runtime nodejs.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNode } = await import("./instrumentation-node");
    await registerNode();
  }
}

// Captura errors no gestionats de Server Components / Route Handlers cap a
// GlitchTip (no fa res si GLITCHTIP_DSN no està configurat — captureRequestError
// simplement no troba cap client Sentry inicialitzat).
export async function onRequestError(...args: Parameters<typeof import("@sentry/nextjs").captureRequestError>) {
  if (!process.env.GLITCHTIP_DSN) return;
  const Sentry = await import("@sentry/nextjs");
  await Sentry.captureRequestError(...args);
}
