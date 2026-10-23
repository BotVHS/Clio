import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";
import type { NextFetchEvent, NextRequest } from "next/server";
import { municipiSlugFromHost, parseMunicipiBaseHosts } from "@/lib/municipi-permissions";
import { hostPublic, hostsDeConfianca, parseHostsExtra } from "@/lib/host-allowlist";
import { accioBloquejadaEnImpersonacio, RUTA_IMPERSONACIO } from "@/lib/impersonacio";

// ─── SEC-005: CSRF protection per a endpoints API de canvi d'estat ────────────
function verifyCsrf(request: NextRequest): boolean {
  const method = request.method;
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return true;

  const pathname = request.nextUrl.pathname;
  if (!pathname.startsWith("/api/")) return true;

  // /api/mcp s'autentica per Bearer token (clau API o OAuth access token), mai
  // per cookie de sessió — el check CSRF basat en Origin no aporta protecció
  // aquí i bloquejava clients legítims (ChatGPT, claude.ai) que POSTegen des
  // d'un origin diferent, p.ex. el registre dinàmic RFC 7591.
  // Prefixos amb barra final: "/api/share" sense barra també eximia qualsevol
  // ruta futura que hi comencés (p. ex. "/api/shared-...").
  const PUBLIC_API_PREFIXES = ["/api/auth/", "/api/share/", "/api/mcp"];
  if (PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p))) return true;

  // Fetch Metadata: el navegador marca les peticions iniciades des d'un altre
  // lloc. Una petició de canvi d'estat "cross-site" amb cookies de sessió és
  // exactament el patró CSRF, encara que no dugui capçalera Origin.
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;

  const origin = request.headers.get("origin");
  if (!origin) return true;

  const host = request.headers.get("host");
  if (!host) return false;

  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}

const { auth } = NextAuth(authConfig);

// ─── Espais municipals ────────────────────────────────────────────────────────
// {slug}.localhost:3000 (o {slug}.<domini de MUNICIPI_BASE_HOSTS>) mostra l'espai
// del municipi: les rutes de pàgina es reescriuen a /municipi/{slug}/... i, sense
// sessió, a la pantalla de login pròpia del municipi (/acces-municipi/{slug}).
const MUNICIPI_BASE_HOSTS = parseMunicipiBaseHosts(process.env.MUNICIPI_BASE_HOSTS);

/** Rutes que en un subdomini de municipi es serveixen tal qual (sense reescriure). */
// "/share/altaveu/": revisió pública d'un vídeo d'Altaveu (G3); l'enllaç es pot haver copiat des del subdomini
// "/interventor": app de camp del Dia D (enllaç màgic + PIN), accessible també des d'un subdomini
const MUNICIPI_HOST_PASSTHROUGH = ["/api/", "/acces-municipi", "/oblidat-contrasenya", "/reset-password", "/.well-known/", "/share/altaveu/", "/interventor"];

/** Ruta interna equivalent per a una petició a un subdomini de municipi. */
function municipiHostPath(slug: string, pathname: string): string {
  const base = `/municipi/${slug}`;
  if (pathname === base || pathname.startsWith(`${base}/`)) return pathname;
  // Cap altre municipi (ni el selector) des del subdomini d'un municipi concret
  if (pathname === "/municipi" || pathname.startsWith("/municipi/")) return base;
  return pathname === "/" ? base : `${base}${pathname}`;
}

/** /municipi/{slug}/... → slug (o null per a /municipi) */
function municipiSlugFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/municipi\/([^/]+)/);
  return m ? m[1] : null;
}

/** Comptes exclusius de municipi: només l'espai municipal i la seva API. */
// /api/altaveu/: l'accés real el decideix lib/altaveu/acces.ts (només espais dels quals és membre);
// la secció de pàgines /altaveu NO: els municipiOnly entren pel muntatge /municipi/{slug}/altaveu.
// /maps/: geometria estàtica i pública (public/maps) que fan servir els minimapes de l'Atles a l'espai.
const MUNICIPI_ONLY_ALLOWED_PREFIXES = ["/municipi", "/api/municipi/", "/api/altaveu/", "/api/me/password", "/maps/"];

/** Dominis de confiança per a les URLs públiques (vegeu lib/host-allowlist.ts). */
const HOSTS_CONFIANCA = hostsDeConfianca({
  urls: [process.env.NEXTAUTH_URL, process.env.AUTH_URL, process.env.NEXT_PUBLIC_APP_URL],
  baseHosts: [...MUNICIPI_BASE_HOSTS, ...parseHostsExtra(process.env.CLIO_TRUSTED_HOSTS)],
});

/** Host canònic si cap capçalera és de confiança (req.nextUrl també ve del Host del client). */
const HOST_CANONIC = (() => {
  try {
    return new URL(process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? "").host;
  } catch {
    return null;
  }
})();

/**
 * Host de la petició validat. Un X-Forwarded-Host que no sigui de confiança
 * s'ignora sempre (nginx el deixa passar tal com l'envia el client). Com a
 * últim recurs s'usa el Host, que el navegador d'una víctima no pot falsejar,
 * perquè l'accés per un domini públic no declarat no quedi trencat; l'enllaç
 * de restabliment de contrasenya (getTrustedOrigin) no té aquest recurs.
 */
function hostPeticio(req: NextRequest): string {
  const host = req.headers.get("host");
  const fallback = host && /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? host : HOST_CANONIC ?? req.nextUrl.host;
  return hostPublic(req.headers.get("x-forwarded-host"), host, HOSTS_CONFIANCA, fallback);
}

/**
 * Construeix una URL pública correcta fins i tot darrere d'un reverse proxy
 * (Cloudflare, nginx). Utilitza x-forwarded-host/proto si són de confiança,
 * en cas contrari cau al nextUrl del middleware.
 */
function publicUrl(req: NextRequest, path: string): URL {
  const host = hostPeticio(req);
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim().toLowerCase();
  const proto =
    fwdProto === "http" || fwdProto === "https"
      ? fwdProto
      : req.nextUrl.protocol.endsWith(":") ? req.nextUrl.protocol.slice(0, -1) : req.nextUrl.protocol;
  return new URL(path, `${proto}://${host}`);
}

/**
 * Rutes de previsualització que el visor mostra en un iframe del mateix origen
 * (PDF, imatges...): X-Frame-Options SAMEORIGIN en lloc de DENY.
 */
const FRAMEABLE_PATHS: RegExp[] = [
  /^\/api\/drive\/preview\/[^/]+\/?$/,
  /^\/api\/drive\/versions\/[^/]+\/preview\/?$/,
  /^\/api\/share\/[^/]+\/preview\/?$/,
  /^\/api\/share\/[^/]+\/node\/.+$/,
];

/**
 * NextAuth (`auth(...)`) substitueix l'origen de la petició pel de AUTH_URL /
 * NEXTAUTH_URL. Next només serveix un rewrite internament si té el mateix origen
 * que el servidor (p. ex. http://localhost:3000); si no, el fa com a proxy
 * extern cap al domini públic. Darrere d'un túnel (Cloudflare) o d'un proxy,
 * això feia que /municipi/... sense sessió (rewrite al login del municipi)
 * tornés un 500. Per això es guarda l'origen intern abans de passar per NextAuth.
 */
export default function middleware(req: NextRequest, ev: NextFetchEvent) {
  const origenIntern = req.nextUrl.origin;
  return auth((reqAmbSessio) => gestiona(reqAmbSessio, origenIntern))(req, ev);
}

function gestiona(req: NextRequest, origenIntern: string) {
  const { nextUrl } = req;

  /** URL de rewrite amb l'origen intern del servidor (vegeu `middleware`). */
  const urlInterna = (path: string): URL => {
    const url = new URL(origenIntern);
    url.pathname = path;
    url.search = nextUrl.search;
    return url;
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const session = (req as any).auth as {
    user?: { mcpOnly?: boolean; municipiOnly?: boolean; master?: boolean; impersonador?: { id: string } | null };
  } | null;

  // CSRF check
  if (!verifyCsrf(req)) {
    return new NextResponse(
      JSON.stringify({ error: "CSRF check failed", code: "CSRF_ERROR" }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
  }

  const requestPath = nextUrl.pathname;
  const hostSlug = municipiSlugFromHost(hostPeticio(req), MUNICIPI_BASE_HOSTS);
  const hostRewrite =
    hostSlug &&
    !MUNICIPI_HOST_PASSTHROUGH.some((p) => requestPath.startsWith(p)) &&
    !/\.[a-z0-9]{1,8}$/i.test(requestPath) // fitxers de /public
      ? municipiHostPath(hostSlug, requestPath)
      : null;
  // A partir d'aquí es decideix sobre la ruta interna (la que realment se servirà)
  const pathname = hostRewrite ?? requestPath;
  const frameable = FRAMEABLE_PATHS.some((re) => re.test(pathname));

  /** Continua (o reescriu a `to`, o a la ruta del subdomini) amb les capçaleres de seguretat. */
  const pass = (to?: string): NextResponse => {
    const target = to ?? (hostRewrite && hostRewrite !== requestPath ? hostRewrite : null);
    let response: NextResponse;
    if (target) {
      response = NextResponse.rewrite(urlInterna(target));
    } else {
      response = NextResponse.next();
    }
    addSecurityHeaders(response, frameable);
    // Dia D (app de camp): el token de l'enllaç màgic va a l'URL i les dades són d'art. 9 RGPD
    if (pathname === "/interventor" || pathname.startsWith("/interventor/")) {
      response.headers.set("Referrer-Policy", "no-referrer");
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      response.headers.set("Cache-Control", "private, no-store");
    }
    // Revisió pública d'Altaveu (G3): el token va a l'URL; no s'ha d'enviar mai com a Referer ni indexar
    if (pathname.startsWith("/share/altaveu/")) {
      response.headers.set("Referrer-Policy", "no-referrer");
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
      response.headers.set("Cache-Control", "private, no-store");
    }
    return response;
  };

  const isMunicipiPath = pathname === "/municipi" || pathname.startsWith("/municipi/");
  const isMunicipiLogin = pathname === "/acces-municipi" || pathname.startsWith("/acces-municipi/");

  // Rutes públiques — no cal sessió
  // /api/mcp i /.well-known/ s'autentiquen amb el seu propi mecanisme (clau API o
  // token OAuth), no amb la cookie de sessió NextAuth — vegeu lib/mcp-auth.ts.
  // /api/public/ només serveix recursos amb un token propi (p. ex. l'àudio temporal dels plens).
  // /interventor: app de camp del Dia D; s'autentica amb la seva galeta (lib/diad-acces.ts) o amb la sessió
  const PUBLIC_PATHS = ["/share/", "/api/share/", "/api/public/", "/api/premsa/cron", "/api/mcp", "/.well-known/", "/oblidat-contrasenya", "/reset-password", "/interventor/"];
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p)) || pathname === "/interventor") {
    return pass();
  }

  // Pantalla de login d'un municipi: pública; amb sessió, directe a l'espai
  if (isMunicipiLogin) {
    if (session?.user) {
      const slug = pathname.split("/")[2];
      return NextResponse.redirect(publicUrl(req, hostSlug ? "/" : slug ? `/municipi/${slug}` : "/municipi"));
    }
    return pass();
  }

  // Espai municipal sense sessió: login propi del municipi, mantenint l'URL
  // (un cop autenticat, recarregar la mateixa adreça ja mostra l'espai)
  if (!session?.user && isMunicipiPath) {
    const slug = municipiSlugFromPath(pathname);
    return pass(slug ? `/acces-municipi/${slug}` : "/acces-municipi");
  }

  const isLoginPage = pathname === "/login";

  if (!session?.user && !isLoginPage) {
    const loginUrl = publicUrl(req, "/login");
    // Preserva la destinació original (sempre relativa: ve de pathname+search de
    // la pròpia petició) perquè el login hi pugui tornar un cop autenticat —
    // p.ex. per al flux de consentiment OAuth de /api/mcp.
    const target = `${pathname}${nextUrl.search}`;
    if (target && target !== "/" && target.startsWith("/") && !target.startsWith("//")) {
      loginUrl.searchParams.set("callbackUrl", target);
    }
    return NextResponse.redirect(loginUrl);
  }

  const municipiOnly = !!session?.user?.municipiOnly;
  const impersonant = !!session?.user?.impersonador;

  // Impersonació (MASTER): accions sensibles bloquejades (credencials, 2FA, claus
  // MCP, rols, tornar a impersonar...). La cookie sempre reflecteix la impersonació
  // que veu el servidor (vegeu lib/impersonacio.ts), així que aquest és el punt central.
  if (impersonant && accioBloquejadaEnImpersonacio(req.method, pathname)) {
    const response = new NextResponse(
      JSON.stringify({ error: "Acció no permesa mentre impersones un usuari", code: "IMPERSONATION_FORBIDDEN" }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
    addSecurityHeaders(response, frameable);
    return response;
  }

  // Sortir de la impersonació ha de funcionar encara que l'usuari impersonat
  // sigui un compte restringit (només MCP o només municipi)
  if (impersonant && pathname === RUTA_IMPERSONACIO) {
    return pass();
  }

  // Consola Master: només MASTER real (no mentre impersona)
  if ((pathname === "/master" || pathname.startsWith("/master/")) && !session?.user?.master) {
    const response = NextResponse.redirect(publicUrl(req, "/"));
    addSecurityHeaders(response, frameable);
    return response;
  }

  if (session?.user && isLoginPage) {
    return NextResponse.redirect(
      publicUrl(req, session.user.mcpOnly ? "/compte" : municipiOnly ? (hostSlug ? "/" : "/municipi") : "/")
    );
  }

  // Comptes exclusius de municipi: cap altra part de Clio
  if (municipiOnly && !MUNICIPI_ONLY_ALLOWED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`))) {
    if (pathname.startsWith("/api/")) {
      const response = new NextResponse(
        JSON.stringify({ error: "Aquest compte només té accés als municipis assignats", code: "FORBIDDEN" }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
      addSecurityHeaders(response, frameable);
      return response;
    }
    const response = NextResponse.redirect(publicUrl(req, hostSlug ? "/" : "/municipi"));
    addSecurityHeaders(response, frameable);
    return response;
  }

  // Comptes "només MCP": sense accés al panell normal, únicament a /compte/*
  // (clau MCP, seguretat/2FA) — l'API /api/mcp ja és pública més amunt.
  if (session?.user?.mcpOnly) {
    const MCP_ONLY_ALLOWED_PREFIXES = ["/compte", "/api/me"];
    if (!MCP_ONLY_ALLOWED_PREFIXES.some((p) => pathname.startsWith(p))) {
      const response = NextResponse.redirect(publicUrl(req, "/compte"));
      addSecurityHeaders(response, frameable);
      return response;
    }
  }

  // Rewrite /arxius/folder/subfolder → /arxius
  if (session?.user && pathname.startsWith("/arxius/")) {
    const rest = pathname.slice("/arxius/".length);
    const firstSegment = rest.split("/")[0];
    // Subpàgines reals de /arxius (cal afegir-hi cada pàgina nova: si no, es reescriu a /arxius)
    const STATIC_ARXIUS = ["configuracio", "estadistiques", "cerca", "enllacos", "duplicats", "vigilancies", "traca", "espai", "colleccions"];
    const isKnownRoute = STATIC_ARXIUS.includes(firstSegment) || rest.includes("/editar");
    if (!isKnownRoute) {
      const response = NextResponse.rewrite(urlInterna("/arxius"));
      addSecurityHeaders(response, frameable);
      return response;
    }
  }

  return pass();
}

// SEC-015: Add security headers to all responses
// NOTE: Content-Security-Policy is defined in next.config.mjs headers() to avoid
// overriding the correct CSP (which needs 'unsafe-inline' for Next.js hydration scripts).
function addSecurityHeaders(response: NextResponse, frameable = false): void {
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains; preload"
  );
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", frameable ? "SAMEORIGIN" : "DENY");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
}

export const config = {
  // Exclou /api/auth/ del middleware — les gestiona exclusivament el route handler
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts|api/auth).*)"],
};
