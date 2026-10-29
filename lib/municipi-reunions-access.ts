/**
 * Reunions — control d'accés. NOMÉS servidor.
 *
 * Nivell efectiu sobre una reunió = permís de rol «reunions», limitat per la
 * visibilitat: les reunions RESTRINGIDES només les veuen l'autor, els membres
 * de la llista d'accés i qui té «reunions.totes». Mai per sobre del rol.
 * Si no s'hi té accés es respon 404 (no es revela que existeix).
 */

import type { Prisma } from "@prisma/client";
import type { Session } from "next-auth";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { audit } from "./audit-logger";
import { requireMunicipiApi, type MunicipiAccess } from "./municipi-access";
import { municipiLevelAtLeast, type PermLevel } from "./municipi-permissions";

const ORDRE: Record<PermLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };
const minNivell = (a: PermLevel, b: PermLevel): PermLevel => (ORDRE[a] <= ORDRE[b] ? a : b);
const maxNivell = (a: PermLevel, b: PermLevel): PermLevel => (ORDRE[a] >= ORDRE[b] ? a : b);

export interface ReunioAccesInfo {
  id: string;
  espaiId: string;
  visibilitat: string;
  autorId: string | null;
}

/** Càlcul pur del nivell (testejable). `llista` = nivell de la llista d'accés (o NONE). */
export function calcularNivellReunio(
  permisos: Record<string, PermLevel | undefined>,
  userId: string,
  r: { visibilitat: string; autorId: string | null },
  llista: PermLevel
): PermLevel {
  const rol = permisos["reunions"] ?? "NONE";
  if (rol === "NONE") return "NONE";
  if (r.visibilitat !== "RESTRINGIDA") return rol;
  if (r.autorId && r.autorId === userId) return rol;
  const sup = permisos["reunions.totes"] ?? "NONE";
  return minNivell(rol, maxNivell(llista, sup));
}

export async function nivellReunio(access: MunicipiAccess, userId: string, r: Pick<ReunioAccesInfo, "id" | "visibilitat" | "autorId">): Promise<PermLevel> {
  let llista: PermLevel = "NONE";
  if (r.visibilitat === "RESTRINGIDA" && access.membre && r.autorId !== userId) {
    const a = await prisma.municipiReunioAcces.findUnique({
      where: { reunioId_membreId: { reunioId: r.id, membreId: access.membre.id } },
      select: { nivell: true },
    });
    if (a) llista = a.nivell === "EDIT" ? "EDIT" : "VIEW";
  }
  return calcularNivellReunio(access.permisos, userId, r, llista);
}

/** Filtre de les reunions que l'usuari pot veure dins l'espai. */
export function whereReunionsVisibles(espaiId: string, access: MunicipiAccess, userId: string): Prisma.MunicipiReunioWhereInput {
  if (!municipiLevelAtLeast(access.permisos["reunions"], "VIEW")) return { espaiId, id: "__cap__" };
  if (municipiLevelAtLeast(access.permisos["reunions.totes"], "VIEW")) return { espaiId };
  return {
    espaiId,
    OR: [
      { visibilitat: { not: "RESTRINGIDA" } },
      { autorId: userId },
      ...(access.membre ? [{ acces: { some: { membreId: access.membre.id } } }] : []),
    ],
  };
}

/** Pot canviar la visibilitat i la llista d'accés: l'autor amb EDIT, o «reunions.totes» EDIT. */
export function potGestionarAcces(access: MunicipiAccess, userId: string, r: Pick<ReunioAccesInfo, "autorId">, nivell: PermLevel): boolean {
  if (municipiLevelAtLeast(access.permisos["reunions.totes"], "EDIT") && municipiLevelAtLeast(access.permisos["reunions"], "EDIT")) return true;
  return r.autorId === userId && nivell === "EDIT";
}

export type ReunioApiResult =
  | { ok: true; session: Session; access: MunicipiAccess; reunio: ReunioAccesInfo; nivell: PermLevel }
  | { ok: false; response: Response };

/**
 * Guard de les rutes /api/municipi/[slug]/reunions/[id]/...
 * `extra`: permisos addicionals obligatoris (p. ex. [["reunions.eliminar","EDIT"]]).
 */
export async function requireReunioApi(
  slug: string,
  reunioId: string,
  min: PermLevel,
  extra: Array<[string, PermLevel]> = []
): Promise<ReunioApiResult> {
  const r = await requireMunicipiApi(slug, "reunions", min);
  if (!r.ok) return r;
  const { session, access } = r;
  for (const [k, m] of extra) {
    if (!municipiLevelAtLeast(access.permisos[k], m)) {
      return { ok: false, response: errorResponse("No tens permís per a aquesta acció", "FORBIDDEN", 403) };
    }
  }
  const reunio = await prisma.municipiReunio.findFirst({
    where: { id: reunioId, espaiId: access.espai.id },
    select: { id: true, espaiId: true, visibilitat: true, autorId: true },
  });
  const nivell = reunio ? await nivellReunio(access, session.user.id, reunio) : "NONE";
  if (!reunio || !municipiLevelAtLeast(nivell, min)) {
    if (reunio) {
      await audit({
        userId: session.user.id,
        userEmail: session.user.email,
        action: "MUNICIPI_ACCESS_DENIED",
        resource: "MunicipiReunio",
        resourceId: reunio.id,
        details: { reason: "REUNIO_RESTRINGIDA", espaiId: access.espai.id, slug, min },
        espaiId: access.espai.id,
        outcome: "FAILURE",
        severity: "WARN",
      }).catch(() => null);
    }
    return { ok: false, response: errorResponse("Reunió no trobada", "NOT_FOUND", 404) };
  }
  return { ok: true, session, access, reunio, nivell };
}

export const NO_STORE = { "Cache-Control": "private, no-store" } as const;
