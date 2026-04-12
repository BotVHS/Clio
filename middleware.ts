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

  const PUBLIC_API_PREFIXES = ["/api/auth", "/api/share"];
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

export default auth(function middleware(req) {
  const { nextUrl } = req;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const session = (req as any).auth as { user?: unknown } | null;

  // CSRF check
  if (!verifyCsrf(req)) {
    return new NextResponse(
      JSON.stringify({ error: "CSRF check failed", code: "CSRF_ERROR" }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
  }

  const pathname = nextUrl.pathname;

  // Rutes públiques — no cal sessió
  const PUBLIC_PATHS = ["/share/", "/api/share/"];
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const isLoginPage = pathname === "/login";

  if (!session?.user && !isLoginPage) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  if (session?.user && isLoginPage) {
    return NextResponse.redirect(new URL("/", req.url));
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
      return NextResponse.rewrite(url);
    }
  }

  return NextResponse.next();
});

export const config = {
  // Exclou /api/auth/ del middleware — les gestiona exclusivament el route handler
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts|api/auth).*)"],
};
