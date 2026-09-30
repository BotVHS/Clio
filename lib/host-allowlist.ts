/**
 * Hosts de confiança per construir URLs absolutes (redireccions del middleware).
 *
 * `x-forwarded-host` i `host` arriben del client: sense validar-los, una
 * petició amb `x-forwarded-host: evil.example` feia que el middleware
 * redirigís a http://evil.example/login (open redirect / enverinament de
 * cache). Només s'accepten els hosts configurats (NEXTAUTH_URL,
 * NEXT_PUBLIC_APP_URL, MUNICIPI_BASE_HOSTS) i els seus subdominis.
 *
 * Part pura (sense dependències): s'usa al middleware (Edge) i es testeja a
 * __tests__/host-allowlist.test.ts.
 */

/** Hostname sense port ni punt final, en minúscules. */
export function normalitzaHost(host: string): string {
  return host.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}

/** Dominis base de confiança a partir de les variables d'entorn. */
export function hostsDeConfianca(env: { urls: Array<string | undefined>; baseHosts: string[] }): string[] {
  const out = new Set<string>();
  for (const u of env.urls) {
    if (!u) continue;
    try {
      out.add(normalitzaHost(new URL(u).host));
    } catch {
      /* URL mal formada: s'ignora */
    }
  }
  for (const h of env.baseHosts) if (h.trim()) out.add(normalitzaHost(h));
  return Array.from(out);
}

/** Cert si `host` és un dels dominis de confiança o un subdomini seu. */
export function hostPermes(host: string | null | undefined, confianca: readonly string[]): boolean {
  if (!host) return false;
  // Un Host legítim no porta credencials, camins ni espais
  if (/[\s/@\\]/.test(host)) return false;
  const h = normalitzaHost(host);
  if (!h) return false;
  return confianca.some((base) => h === base || h.endsWith(`.${base}`));
}

/**
 * Tria el host per a URLs públiques: primer x-forwarded-host (reverse proxy),
 * després Host, i només si són de confiança; si cap ho és, `fallback`.
 */
export function hostPublic(
  forwardedHost: string | null | undefined,
  host: string | null | undefined,
  confianca: readonly string[],
  fallback: string
): string {
  const fwd = forwardedHost?.split(",")[0]?.trim();
  if (fwd && hostPermes(fwd, confianca)) return fwd;
  if (host && hostPermes(host, confianca)) return host;
  return fallback;
}

/** Llegeix CLIO_TRUSTED_HOSTS ("clio.exemple.cat,intranet.exemple.cat"): dominis públics addicionals. */
export function parseHostsExtra(env: string | undefined): string[] {
  return (env ?? "").split(",").map((h) => h.trim()).filter(Boolean);
}
