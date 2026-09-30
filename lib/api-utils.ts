import { NextResponse } from "next/server";
import { auth } from "./auth";
import { logger } from "./logger";
import { hostPublic, hostsDeConfianca, parseHostsExtra } from "./host-allowlist";
import { parseMunicipiBaseHosts } from "./municipi-permissions";
export function errorResponse(message: string, code: string, status: number) {
  return NextResponse.json({ error: message, code }, { status });
}

/**
 * Origen públic (esquema+host) de la petició, tenint en compte un reverse proxy
 * (Cloudflare, nginx) via x-forwarded-host/proto. Usat per construir URLs
 * absolutes autocontingudes (p.ex. metadades OAuth/MCP) sense hardcodejar el domini.
 */
export function getPublicOrigin(req: Request): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost";
  const proto =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Com getPublicOrigin, però només amb hosts de confiança (vegeu
 * lib/host-allowlist.ts). Obligatori per a enllaços que viatgen per correu amb
 * un secret (restabliment de contrasenya): un X-Forwarded-Host del client els
 * podria apuntar a un domini de l'atacant i robar el token.
 */
export function getTrustedOrigin(req: Request): string {
  const confianca = hostsDeConfianca({
    urls: [process.env.NEXTAUTH_URL, process.env.AUTH_URL, process.env.NEXT_PUBLIC_APP_URL],
    baseHosts: [...parseMunicipiBaseHosts(process.env.MUNICIPI_BASE_HOSTS), ...parseHostsExtra(process.env.CLIO_TRUSTED_HOSTS)],
  });
  let canonic = "localhost";
  try {
    canonic = new URL(process.env.NEXTAUTH_URL ?? process.env.AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "").host || canonic;
  } catch {
    /* sense URL configurada */
  }
  const host = hostPublic(req.headers.get("x-forwarded-host"), req.headers.get("host"), confianca, canonic);
  const fwdProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const proto =
    fwdProto === "http" || fwdProto === "https"
      ? fwdProto
      : host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
  return `${proto}://${host}`;
}

export function zodErrorResponse(error: { issues: Array<{ message: string }> }) {
  const message = error.issues.map((e) => e.message).join(", ");
  return errorResponse(message, "VALIDATION_ERROR", 400);
}

export async function getAuthSession() {
  const session = await auth();
  if (!session?.user) {
    return null;
  }
  return session;
}

export function withAuth(
  handler: (
    req: Request,
    context: { params: Record<string, string> }
  ) => Promise<NextResponse>
) {
  return async (
    req: Request,
    context: { params: Record<string, string> }
  ) => {
    const session = await getAuthSession();
    if (!session) {
      return errorResponse("No autenticat", "UNAUTHORIZED", 401);
    }

    try {
      return await handler(req, context);
    } catch (error) {
      logger.error({ error, url: req.url, method: req.method }, "API error");
      return errorResponse("Error intern del servidor", "INTERNAL_ERROR", 500);
    }
  };
}
