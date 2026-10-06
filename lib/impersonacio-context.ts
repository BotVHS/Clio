/**
 * Context d'impersonació de la petició en curs, per a l'auditoria global.
 * NOMÉS servidor (Node).
 *
 * audit() no rep la sessió (i no pot cridar auth(): el callback jwt mateix
 * audita i provocaria recursió), de manera que llegeix la cookie de sessió de
 * la petició en curs, la desxifra i, si porta una impersonació vigent, afegeix
 * `impersonatorId` als detalls de cada entrada. Fora d'una petició (cron,
 * scripts, tests) no fa res.
 */

import { impersonacioVigent } from "./impersonacio";

const NOMS_COOKIE = ["__Secure-authjs.session-token", "authjs.session-token"];

/** Memòria cau per valor de cookie (evita desxifrar el JWE a cada audit()). */
const cache = new Map<string, { ctx: ContextImpersonacio | null; expiraAt: number }>();
const CACHE_MAX = 500;

export interface ContextImpersonacio {
  impersonatorId: string;
  targetId: string;
}

export async function contextImpersonacio(): Promise<ContextImpersonacio | null> {
  try {
    const { cookies } = await import("next/headers");
    const jar = cookies();
    let nom: string | null = null;
    let valor: string | null = null;
    for (const n of NOMS_COOKIE) {
      const directa = jar.get(n)?.value;
      if (directa) { nom = n; valor = directa; break; }
      // Cookie fragmentada (Auth.js la divideix en .0, .1... si supera ~4 KB)
      const parts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const p = jar.get(`${n}.${i}`)?.value;
        if (!p) break;
        parts.push(p);
      }
      if (parts.length) { nom = n; valor = parts.join(""); break; }
    }
    if (!nom || !valor) return null;

    const now = Date.now();
    const hit = cache.get(valor);
    if (hit && hit.expiraAt > now) {
      return hit.ctx;
    }

    const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
    if (!secret) return null;
    const { decode } = await import("next-auth/jwt");
    const token = await decode({ token: valor, secret, salt: nom });
    if (!token) return null;

    const imp = (token as { imp?: unknown }).imp;
    const vigent = impersonacioVigent(imp, now);
    const ctx = vigent && typeof token.id === "string" ? { impersonatorId: token.id, targetId: imp.targetId } : null;

    if (cache.size > CACHE_MAX) cache.clear();
    cache.set(valor, {
      ctx,
      // Sense impersonació: es recorda 60 s; amb impersonació, fins que caduca
      expiraAt: vigent ? Math.min(imp.expiraAt, now + 60_000) : now + 60_000,
    });
    return ctx;
  } catch {
    return null;
  }
}
