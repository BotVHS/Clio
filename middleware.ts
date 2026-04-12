import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

// ─── SEC-005: CSRF protection per a endpoints API de canvi d'estat ────────────
// Verifica que l'Origin de la petició coincideix amb l'host del servidor.
// Defensa contra atacs CSRF de llocs web maliciosos que fan fetch cross-origin.
function verifyCsrf(request: NextRequest): boolean {
  const method = request.method;
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(method)) return true;

  const pathname = request.nextUrl.pathname;
  if (!pathname.startsWith("/api/")) return true;

  // Endpoints públics (sense sessió) → no aplica CSRF
  const PUBLIC_API_PREFIXES = ["/api/auth", "/api/share"];
  if (PUBLIC_API_PREFIXES.some((p) => pathname.startsWith(p))) return true;

  const origin = request.headers.get("origin");
  if (!origin) return true; // Same-origin requests (curl, SSR) no envien Origin

  const host = request.headers.get("host");
  if (!host) return false;

  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  // SEC-005: Rebutja peticions cross-origin a endpoints de canvi d'estat
  if (!verifyCsrf(request)) {
    return new NextResponse(
      JSON.stringify({ error: "CSRF check failed", code: "CSRF_ERROR" }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
  }

  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname === "/login";

  // Rutes públiques que no requereixen autenticació
  const PUBLIC_PATHS = ["/share/", "/api/share/"];
  const isPublicPath = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!token && !isLoginPage && !isPublicPath) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  if (token && isLoginPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Rewrite /arxius/folder/subfolder paths to /arxius (client handles routing via window.location)
  if (token) {
    const STATIC_ARXIUS = ['configuracio', 'estadistiques', 'cerca'];
    if (pathname.startsWith('/arxius/')) {
      const rest = pathname.slice('/arxius/'.length);
      const firstSegment = rest.split('/')[0];
      const isKnownRoute = STATIC_ARXIUS.includes(firstSegment) || rest.includes('/editar');
      if (!isKnownRoute) {
        const url = request.nextUrl.clone();
        url.pathname = '/arxius';
        return NextResponse.rewrite(url);
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Inclou /api/ per a la verificació CSRF; exclou recursos estàtics
    "/((?!_next/static|_next/image|favicon.ico|fonts).*)",
  ],
};
