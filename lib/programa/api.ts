/**
 * Programa electoral — utilitats per a les rutes /api/municipi/[slug]/programa/... NOMÉS servidor.
 *
 * Ús típic:
 *   export async function GET(req, { params }) {
 *     return ambActor(req, params.slug, "VIEW", async (actor) => NextResponse.json(await obtenirPunt(actor, params.puntId)));
 *   }
 *
 * requireMunicipiApi() comprova que l'usuari és membre de l'espai i té el permís
 * `programa` (404 si no n'és membre); el control fi (aprovar, coordinar, IA...)
 * el fa la capa de servei amb les capacitats derivades dels permisos de l'espai.
 */

import { NextResponse, type NextRequest } from "next/server";
import { errorResponse } from "../api-utils";
import { getClientIp, getUserAgent } from "../audit-logger";
import { logger } from "../logger";
import { currentMunicipiUser, requireMunicipiApi } from "../municipi-access";
import { ProgramaError, type Actor } from "./acces";
import type { PermLevel } from "../permissions-catalog";

/** Converteix qualsevol error en resposta JSON coherent ({ error, code, ...extra }). */
export function respostaError(e: unknown): Response {
  if (e instanceof ProgramaError) {
    return NextResponse.json({ error: e.message, code: e.code, ...(e.extra ?? {}) }, { status: e.status });
  }
  logger.error({ err: e instanceof Error ? e.message : String(e), stack: e instanceof Error ? e.stack : undefined }, "[programa] Error inesperat");
  return errorResponse("Error intern del servidor", "INTERNAL_ERROR", 500);
}

/**
 * Comprova l'accés a l'espai (`programa` ≥ min), construeix l'Actor i executa
 * el handler capturant errors.
 */
export async function ambActor(
  req: NextRequest | Request,
  slug: string,
  min: PermLevel,
  handler: (actor: Actor) => Promise<Response>,
  opts: { via?: "MANUAL" | "IA" } = {}
): Promise<Response> {
  const perm = await requireMunicipiApi(slug, "programa", min);
  if (!perm.ok) return perm.response;
  const u = perm.session.user;
  const usuari = await currentMunicipiUser(perm.session);
  const actor: Actor = {
    userId: u.id,
    email: u.email ?? "",
    nom: u.name ?? u.email ?? "Usuari",
    role: usuari.role,
    via: opts.via ?? "MANUAL",
    espai: { id: perm.access.espai.id, slug: perm.access.espai.slug, nom: perm.access.espai.nom },
    permisos: perm.access.permisos,
    municipiOnly: !!usuari.municipiOnly,
    ipAddress: "headers" in req ? getClientIp(req as NextRequest) : null,
    userAgent: "headers" in req ? getUserAgent(req as NextRequest) : null,
  };
  try {
    return await handler(actor);
  } catch (e) {
    return respostaError(e);
  }
}

/** Llegeix el body JSON; llença BAD_INPUT si no és un objecte. */
export async function llegirJson<T = Record<string, unknown>>(req: Request): Promise<T> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ProgramaError("Cos de la petició no vàlid", "BAD_INPUT");
  return body as T;
}

/** Llista separada per comes d'un query param ("a,b,c" → ["a","b","c"]). */
export function llistaParam(v: string | null): string[] | undefined {
  if (!v) return undefined;
  const l = v.split(",").map((x) => x.trim()).filter(Boolean);
  return l.length ? l : undefined;
}
