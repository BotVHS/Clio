import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth.config";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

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
  const PUBLIC_API_PREFIXES = ["/api/auth", "/api/share", "/api/mcp"];
  if (PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p))) return true;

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

/**
 * Construeix una URL pública correcta fins i tot darrere d'un reverse proxy
 * (Cloudflare, nginx). Utilitza x-forwarded-host/proto si estan disponibles,
 * en cas contrari cau al nextUrl del middleware.
 */
function publicUrl(req: NextRequest, path: string): URL {
  const host =
    req.headers.get("x-forwarded-host") ??
    req.headers.get("host") ??
    req.nextUrl.host;
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ??
    (req.nextUrl.protocol.endsWith(":") ? req.nextUrl.protocol.slice(0, -1) : req.nextUrl.protocol);
  return new URL(path, `${proto}://${host}`);
}

export default auth(function middleware(req) {
  const { nextUrl } = req;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const session = (req as any).auth as { user?: { mcpOnly?: boolean } } | null;

  // CSRF check
  if (!verifyCsrf(req)) {
    return new NextResponse(
      JSON.stringify({ error: "CSRF check failed", code: "CSRF_ERROR" }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
  }

  const pathname = nextUrl.pathname;

  // Rutes públiques — no cal sessió
  // /api/mcp i /.well-known/ s'autentiquen amb el seu propi mecanisme (clau API o
  // token OAuth), no amb la cookie de sessió NextAuth — vegeu lib/mcp-auth.ts.
  const PUBLIC_PATHS = ["/share/", "/api/share/", "/api/premsa/cron", "/api/mcp", "/.well-known/", "/oblidat-contrasenya", "/reset-password"];
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    const response = NextResponse.next();
    addSecurityHeaders(response);
    return response;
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

  if (session?.user && isLoginPage) {
    return NextResponse.redirect(publicUrl(req, session.user.mcpOnly ? "/compte" : "/"));
  }

  // Comptes "només MCP": sense accés al panell normal, únicament a /compte/*
  // (clau MCP, seguretat/2FA) — l'API /api/mcp ja és pública més amunt.
  if (session?.user?.mcpOnly) {
    const MCP_ONLY_ALLOWED_PREFIXES = ["/compte", "/api/me"];
    if (!MCP_ONLY_ALLOWED_PREFIXES.some((p) => pathname.startsWith(p))) {
      const response = NextResponse.redirect(publicUrl(req, "/compte"));
      addSecurityHeaders(response);
      return response;
    }
  }

  // Rewrite /arxius/folder/subfolder → /arxius
  if (session?.user && pathname.startsWith("/arxius/")) {
    const rest = pathname.slice("/arxius/".length);
    const firstSegment = rest.split("/")[0];
    const STATIC_ARXIUS = ["configuracio", "estadistiques", "cerca"];
    const isKnownRoute = STATIC_ARXIUS.includes(firstSegment) || rest.includes("/editar");
    if (!isKnownRoute) {
      const url = nextUrl.clone();
      url.pathname = "/arxius";
      const response = NextResponse.rewrite(url);
      addSecurityHeaders(response);
      return response;
    }
  }

  const response = NextResponse.next();
  addSecurityHeaders(response);
  return response;
});

// SEC-015: Add security headers to all responses
// NOTE: Content-Security-Policy is defined in next.config.mjs headers() to avoid
// overriding the correct CSP (which needs 'unsafe-inline' for Next.js hydration scripts).
function addSecurityHeaders(response: NextResponse): void {
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains; preload"
  );
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
}

export const config = {
  // Exclou /api/auth/ del middleware — les gestiona exclusivament el route handler
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts|api/auth).*)"],
};
