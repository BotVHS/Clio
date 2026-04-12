import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function middleware(request: NextRequest) {
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  const isLoginPage = request.nextUrl.pathname === "/login";

  if (!token && !isLoginPage) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  if (token && isLoginPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  // Rewrite /arxius/folder/subfolder paths to /arxius (client handles routing via window.location)
  if (token) {
    const pathname = request.nextUrl.pathname;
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
    "/((?!api|share|_next/static|_next/image|favicon.ico|fonts).*)",
  ],
};
