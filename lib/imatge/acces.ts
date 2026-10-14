/**
 * Altaveu Imatge — accés i ANTIFILTRACIÓ entre municipis (docs/imatge/contracte.md §6.2).
 * NOMÉS servidor. Mateixes regles que el vídeo (lib/altaveu/acces.ts), que és la
 * font única de veritat: els projectes d'imatge tenen la mateixa forma
 * d'accés (propietari, àmbit municipal, visibilitat, membres) i fan servir
 * `nivellProjecte`, `potEliminarProjecte`, `potCompartir`, `potAprovar`…
 *
 *  1. Sense accés → 404 (mai 403); amb lectura però sense el nivell → 403.
 *  2. Un document amb àmbit E només pot referenciar recursos (VideoRecurs),
 *     projectes enllaçats i marques sense àmbit o d'E (`comprovaReferencies`).
 *     Un document sense àmbit adopta el de l'únic espai dels seus recursos.
 *  3. Les tessel·les es serveixen NOMÉS a través d'un projecte visible que les
 *     referencia (ImatgeProjecteTessella); pujar-ne una que ja existeix no
 *     revela res (el servidor sempre demana el cos si el projecte no la té).
 */

import type { Session } from "next-auth";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { errorResponse } from "../api-utils";
import {
  comprovaAmbit,
  filtreProjectesVisibles,
  nivellAlMenys,
  nivellProjecte,
  nivellRecurs,
  requireAltaveuApi,
  type ContextAltaveu,
  type NivellAltaveu,
} from "../altaveu/acces";
import { ID_RE } from "../altaveu/api";
import { projectesEnllacats, recursosDocument } from "./model/consultes";
import type { DocumentImatge } from "./model/document";

/** Projectes d'imatge visibles (mateixa lògica que `nivellProjecte ≥ VIEW`; els camps d'accés són idèntics als de VideoProjecte) */
export function filtreProjectesImatgeVisibles(ctx: ContextAltaveu): Prisma.ImatgeProjecteWhereInput {
  return filtreProjectesVisibles(ctx) as unknown as Prisma.ImatgeProjecteWhereInput;
}

const SELECT_ACCES = {
  id: true,
  propietariId: true,
  espaiMunicipalId: true,
  visibilitat: true,
  membres: { select: { userId: true, rol: true } },
} satisfies Prisma.ImatgeProjecteSelect;

export type ProjecteImatgeAmbAcces = Prisma.ImatgeProjecteGetPayload<{ select: typeof SELECT_ACCES }>;

type Falla = { ok: false; response: Response };

/** Guard d'un projecte d'imatge: 404 si no existeix o no el pot veure; 403 si el veu però no arriba a `min`. */
export async function requireProjecteImatge(
  id: string,
  min: NivellAltaveu,
): Promise<{ ok: true; ctx: ContextAltaveu; session: Session; projecte: ProjecteImatgeAmbAcces; nivell: NivellAltaveu } | Falla> {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r;
  const noTrobat: Falla = { ok: false, response: errorResponse("Projecte no trobat", "NOT_FOUND", 404) };
  if (!ID_RE.test(id)) return noTrobat;
  const projecte = await prisma.imatgeProjecte.findUnique({ where: { id }, select: SELECT_ACCES });
  if (!projecte) return noTrobat;
  const n = nivellProjecte(r.ctx, projecte);
  if (n === "NONE") return noTrobat;
  if (!nivellAlMenys(n, min)) return { ok: false, response: errorResponse("No pots editar aquest projecte", "FORBIDDEN", 403) };
  return { ok: true, ctx: r.ctx, session: r.session, projecte, nivell: n };
}

export interface RecursPerReferencia {
  id: string;
  tipus: string;
  propietariId: string | null;
  espaiMunicipalId: string | null;
  visibilitat: string;
  origenTipus: string;
}

export type ResultatReferencies =
  | { ok: true; espaiMunicipalId: string | null; adopta: boolean; recursIds: string[] }
  | { ok: false; status: 404 | 422; codi: "RECURS_NO_TROBAT" | "RECURS_NO_IMATGE" | "PROJECTE_NO_TROBAT" | "AMBIT_INCOMPATIBLE"; detall: string[] };

/**
 * Regla pura (testejable): els recursos han d'existir, ser IMATGE, ser
 * visibles per a l'usuari (o ja ser al projecte) i compartir àmbit amb el
 * projecte. `jaAlProjecte`: recursos que el projecte ja referenciava (un
 * col·laborador pot no veure'ls a la seva biblioteca però sí desar el document).
 */
export function comprovaRecursos(
  ctx: ContextAltaveu,
  projecteEspaiId: string | null,
  ids: string[],
  recursos: RecursPerReferencia[],
  jaAlProjecte: Set<string> = new Set(),
  espaisProjectesEnllacats: Array<string | null> = [],
): ResultatReferencies {
  const mapa = new Map(recursos.map((r) => [r.id, r]));
  const falten = ids.filter((i) => {
    const r = mapa.get(i);
    return !r || (!jaAlProjecte.has(i) && nivellRecurs(ctx, r) === "NONE");
  });
  if (falten.length) return { ok: false, status: 404, codi: "RECURS_NO_TROBAT", detall: falten };
  const noImatge = ids.filter((i) => mapa.get(i)!.tipus !== "IMATGE");
  if (noImatge.length) return { ok: false, status: 422, codi: "RECURS_NO_IMATGE", detall: noImatge };
  const a = comprovaAmbit(projecteEspaiId, [...ids.map((i) => mapa.get(i)!.espaiMunicipalId), ...espaisProjectesEnllacats]);
  if (!a.ok) return { ok: false, status: 422, codi: "AMBIT_INCOMPATIBLE", detall: a.error.espais };
  return { ok: true, espaiMunicipalId: a.espaiMunicipalId, adopta: a.adopta, recursIds: ids };
}

/** Comprova totes les referències externes d'un document (recursos i projectes enllaçats) contra la BD */
export async function comprovaReferencies(ctx: ContextAltaveu, doc: DocumentImatge, projecte: { id: string | null; espaiMunicipalId: string | null }): Promise<ResultatReferencies> {
  const ids = recursosDocument(doc);
  const enllacats = projectesEnllacats(doc).filter((p) => p !== projecte.id);
  const [recursos, ja, projectes] = await Promise.all([
    ids.length ? prisma.videoRecurs.findMany({ where: { id: { in: ids } }, select: { id: true, tipus: true, propietariId: true, espaiMunicipalId: true, visibilitat: true, origenTipus: true } }) : Promise.resolve([]),
    projecte.id && ids.length ? prisma.imatgeProjecteRecurs.findMany({ where: { projecteId: projecte.id, recursId: { in: ids } }, select: { recursId: true } }) : Promise.resolve([]),
    enllacats.length ? prisma.imatgeProjecte.findMany({ where: { id: { in: enllacats } }, select: SELECT_ACCES }) : Promise.resolve([]),
  ]);
  const visibles = projectes.filter((p) => nivellProjecte(ctx, p) !== "NONE");
  if (visibles.length !== enllacats.length) {
    const v = new Set(visibles.map((p) => p.id));
    return { ok: false, status: 404, codi: "PROJECTE_NO_TROBAT", detall: enllacats.filter((p) => !v.has(p)) };
  }
  return comprovaRecursos(
    ctx,
    projecte.espaiMunicipalId,
    ids,
    recursos,
    new Set(ja.map((x) => x.recursId)),
    visibles.map((p) => p.espaiMunicipalId),
  );
}
