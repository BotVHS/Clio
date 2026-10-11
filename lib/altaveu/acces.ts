/**
 * Altaveu v2 — accés i antifiltració (docs/altaveu/v2-pla.md §3.5). NOMÉS servidor.
 *
 * Regles:
 *  1. Entrada a l'API: global `altaveu ≥ VIEW` o membre d'algun espai amb
 *     municipal `altaveu ≥ VIEW`. Els comptes `municipiOnly` tenen sempre
 *     global = NONE: només els valen les regles d'espai.
 *  2. Projecte amb àmbit E: cal municipal `altaveu ≥ VIEW` a E i, si és PRIVAT,
 *     ser-ne propietari o membre explícit. Per editar: municipal `altaveu = EDIT`
 *     (i, si és PRIVAT, propietari o EDITOR). Es recalcula a cada petició: qui
 *     perd l'accés a E perd el projecte encara que en sigui propietari.
 *  3. Projecte sense àmbit: global `altaveu ≥ VIEW` i (propietari, membre o
 *     visibilitat ORGANITZACIO amb `altaveu.organitzacio ≥ VIEW`, només lectura).
 *     Editar: global `altaveu = EDIT` i (propietari o membre EDITOR).
 *  4. Recursos: les mateixes regles sense membres; els de BIBLIOTECA (sons i
 *     adhesius lliures) els pot veure qui pot entrar a l'API. Un recurs també
 *     es pot llegir a través d'un projecte visible que el conté (`requireRecurs`
 *     amb `projecteId`), però no apareix a la biblioteca de l'usuari.
 *  5. Sense accés → 404 (mai 403, per no revelar-ne l'existència). Amb accés de
 *     lectura però sense el nivell demanat → 403.
 * La no-barreja d'àmbits és a lib/altaveu/edicio.ts (`comprovaAmbit`, `validaEdicio`).
 */

import type { Session } from "next-auth";
import type { Prisma, Role } from "@prisma/client";
import { auth } from "../auth";
import { prisma } from "../prisma";
import { errorResponse } from "../api-utils";
import { getEffectivePermissions } from "../permissions";
import { currentMunicipiUser, isMasterMunicipi, rolPermisos } from "../municipi-access";
import { fullMunicipiPermisos, type MunicipiPermisos } from "../municipi-permissions";
import type { OrigenRecursTipus, RolMembre, VisibilitatAltaveu } from "./base";
import { ID_RE } from "./api";

export { comprovaAmbit } from "./edicio";

export type NivellAltaveu = "NONE" | "VIEW" | "EDIT";

export interface EspaiAltaveu {
  slug: string;
  nivell: NivellAltaveu;
  /** municipal `altaveu.eliminar` */
  eliminar: boolean;
  /** municipal `altaveu.marca` */
  marca: boolean;
  /** v3 (G2): municipal `altaveu.aprovar` */
  aprovar?: boolean;
  /** Seguretat (S12): municipal `plens ≥ VIEW` (transcripcions dels plens d'aquest espai) */
  plens?: boolean;
}

export interface ContextAltaveu {
  userId: string;
  role: Role;
  municipiOnly: boolean;
  /** Nivell del permís global (NONE per als municipiOnly) */
  global: NivellAltaveu;
  globalOrganitzacio: NivellAltaveu;
  globalYoutube: boolean;
  globalEliminar: boolean;
  globalMarca: boolean;
  /** v3 (G2): global `altaveu.aprovar` */
  globalAprovar?: boolean;
  /** Global `drive.exportar ≥ VIEW` (importar des del Drive) */
  globalDriveExportar: boolean;
  /** espaiId → permisos municipals d'Altaveu (només espais actius on el nivell ≥ VIEW; MASTER: tots) */
  espais: Map<string, EspaiAltaveu>;
}

export interface ProjecteAcces {
  propietariId: string | null;
  espaiMunicipalId: string | null;
  visibilitat: string;
  membres: Array<{ userId: string; rol: string }>;
}

export interface RecursAcces {
  propietariId: string | null;
  espaiMunicipalId: string | null;
  visibilitat: string;
  origenTipus?: string;
}

const ORDRE: Record<NivellAltaveu, number> = { NONE: 0, VIEW: 1, EDIT: 2 };

export function nivellAlMenys(n: NivellAltaveu, min: NivellAltaveu): boolean {
  return ORDRE[n] >= ORDRE[min];
}

function nivell(v: string | undefined): NivellAltaveu {
  return v === "EDIT" || v === "VIEW" ? v : "NONE";
}

// ─── Context ──────────────────────────────────────────────────────────────────

/** Construeix el context a partir de dades ja carregades (pur; testejable). */
export function construeixContext(
  user: { id: string; role: Role; municipiOnly: boolean },
  globals: Record<string, string>,
  espais: Array<{ id: string; slug: string; permisos: MunicipiPermisos }>,
): ContextAltaveu {
  const g = (k: string): NivellAltaveu => (user.municipiOnly ? "NONE" : nivell(globals[k]));
  const mapa = new Map<string, EspaiAltaveu>();
  for (const e of espais) {
    const n = nivell(e.permisos.altaveu);
    if (n === "NONE") continue;
    mapa.set(e.id, { slug: e.slug, nivell: n, eliminar: e.permisos["altaveu.eliminar"] === "EDIT", marca: e.permisos["altaveu.marca"] === "EDIT", aprovar: e.permisos["altaveu.aprovar"] === "EDIT", plens: e.permisos.plens === "VIEW" || e.permisos.plens === "EDIT" });
  }
  const global = g("altaveu");
  return {
    userId: user.id,
    role: user.role,
    municipiOnly: user.municipiOnly,
    global,
    globalOrganitzacio: global === "NONE" ? "NONE" : g("altaveu.organitzacio"),
    globalYoutube: global !== "NONE" && g("altaveu.youtube") === "EDIT",
    globalEliminar: global !== "NONE" && g("altaveu.eliminar") === "EDIT",
    globalMarca: global !== "NONE" && g("altaveu.marca") === "EDIT",
    globalAprovar: global !== "NONE" && g("altaveu.aprovar") === "EDIT",
    globalDriveExportar: nivellAlMenys(g("drive.exportar"), "VIEW"),
    espais: mapa,
  };
}

/** Context d'accés d'Altaveu de l'usuari de la sessió (consultes en viu, sense memòria cau). */
export async function contextAltaveu(session: Session): Promise<ContextAltaveu> {
  const user = await currentMunicipiUser(session);
  const municipiOnly = !!user.municipiOnly;
  const [globals, espais] = await Promise.all([
    municipiOnly ? Promise.resolve({} as Record<string, string>) : getEffectivePermissions(user.id, user.role),
    isMasterMunicipi(user)
      ? prisma.espaiMunicipal.findMany({ where: { actiu: true }, select: { id: true, slug: true } }).then((rows) => rows.map((r) => ({ ...r, permisos: fullMunicipiPermisos() })))
      : prisma.municipiMembre
          .findMany({ where: { userId: user.id, espai: { actiu: true } }, select: { espai: { select: { id: true, slug: true } }, rol: { select: { sistema: true, permisos: true } } } })
          .then((rows) => rows.map((r) => ({ id: r.espai.id, slug: r.espai.slug, permisos: rolPermisos(r.rol) }))),
  ]);
  return construeixContext({ id: user.id, role: user.role, municipiOnly }, globals, espais);
}

/** Nivell màxim amb què l'usuari pot entrar a l'API d'Altaveu. */
export function nivellEntrada(ctx: ContextAltaveu): NivellAltaveu {
  let n = ctx.global;
  for (const e of Array.from(ctx.espais.values())) if (ORDRE[e.nivell] > ORDRE[n]) n = e.nivell;
  return n;
}

// ─── Nivells ──────────────────────────────────────────────────────────────────

export function nivellProjecte(ctx: ContextAltaveu, p: ProjecteAcces): NivellAltaveu {
  const esProp = !!p.propietariId && p.propietariId === ctx.userId;
  const membre = p.membres.find((m) => m.userId === ctx.userId);
  if (p.espaiMunicipalId) {
    const e = ctx.espais.get(p.espaiMunicipalId);
    if (!e || e.nivell === "NONE") return "NONE";
    if (p.visibilitat === "PRIVAT") {
      if (!esProp && !membre) return "NONE";
      return e.nivell === "EDIT" && (esProp || membre?.rol === "EDITOR") ? "EDIT" : "VIEW";
    }
    // ESPAI (i ORGANITZACIO, que no és vàlida amb àmbit: es tracta com ESPAI)
    return e.nivell;
  }
  if (ctx.global === "NONE") return "NONE";
  if (esProp) return ctx.global;
  if (membre) return membre.rol === "EDITOR" && ctx.global === "EDIT" ? "EDIT" : "VIEW";
  if (p.visibilitat === "ORGANITZACIO" && nivellAlMenys(ctx.globalOrganitzacio, "VIEW")) return "VIEW";
  return "NONE";
}

export function nivellRecurs(ctx: ContextAltaveu, r: RecursAcces): NivellAltaveu {
  const esProp = !!r.propietariId && r.propietariId === ctx.userId;
  if (r.espaiMunicipalId) {
    const e = ctx.espais.get(r.espaiMunicipalId);
    if (!e || e.nivell === "NONE") return "NONE";
    if (r.visibilitat === "PRIVAT" && !esProp) return "NONE";
    return e.nivell;
  }
  if (r.origenTipus === "BIBLIOTECA" && nivellEntrada(ctx) !== "NONE") return "VIEW";
  if (ctx.global === "NONE") return "NONE";
  if (esProp) return ctx.global;
  if (r.visibilitat === "ORGANITZACIO" && nivellAlMenys(ctx.globalOrganitzacio, "VIEW")) return "VIEW";
  return "NONE";
}

/** Eliminar un projecte: propietari (amb accés d'edició) o `altaveu.eliminar` (global o de l'espai). */
export function potEliminarProjecte(ctx: ContextAltaveu, p: ProjecteAcces): boolean {
  const n = nivellProjecte(ctx, p);
  if (n === "NONE") return false;
  if (p.propietariId === ctx.userId && n === "EDIT") return true;
  if (p.espaiMunicipalId) return !!ctx.espais.get(p.espaiMunicipalId)?.eliminar;
  return ctx.globalEliminar;
}

/** Eliminar un recurs: les mateixes regles que un projecte (sense membres). */
export function potEliminarRecurs(ctx: ContextAltaveu, r: RecursAcces): boolean {
  if (r.origenTipus === "BIBLIOTECA") return false;
  const n = nivellRecurs(ctx, r);
  if (n === "NONE") return false;
  if (r.propietariId === ctx.userId && n === "EDIT") return true;
  if (r.espaiMunicipalId) return !!ctx.espais.get(r.espaiMunicipalId)?.eliminar;
  return ctx.globalEliminar;
}

/** Compartir, canviar la visibilitat i transferir: només el propietari (amb accés d'edició). */
export function potCompartir(ctx: ContextAltaveu, p: ProjecteAcces): boolean {
  return p.propietariId === ctx.userId && nivellProjecte(ctx, p) === "EDIT";
}

/**
 * Visibilitats que l'usuari pot posar a un projecte o recurs: ESPAI només amb
 * àmbit; ORGANITZACIO només sense àmbit i amb `altaveu.organitzacio = EDIT`.
 */
export function visibilitatsPermeses(ctx: ContextAltaveu, espaiMunicipalId: string | null): VisibilitatAltaveu[] {
  if (espaiMunicipalId) return ["PRIVAT", "ESPAI"];
  return ctx.globalOrganitzacio === "EDIT" && ctx.global === "EDIT" ? ["PRIVAT", "ORGANITZACIO"] : ["PRIVAT"];
}

/**
 * v3 (G2): aprovar o demanar canvis a un projecte en revisió: cal poder-lo veure
 * i `altaveu.aprovar` (municipal si té àmbit, global si no). Qui l'ha enviat a
 * revisió també el pot aprovar si té el permís (la UI n'avisa).
 */
export function potAprovar(ctx: ContextAltaveu, p: ProjecteAcces): boolean {
  if (nivellProjecte(ctx, p) === "NONE") return false;
  if (p.espaiMunicipalId) return !!ctx.espais.get(p.espaiMunicipalId)?.aprovar;
  return !!ctx.globalAprovar;
}

/** Gestionar marques i plantilles: globals amb `altaveu.marca` global; d'un espai amb `altaveu.marca` municipal. */
export function potGestionarMarca(ctx: ContextAltaveu, espaiMunicipalId: string | null, global = false): boolean {
  if (espaiMunicipalId) return !!ctx.espais.get(espaiMunicipalId)?.marca;
  if (global) return ctx.globalMarca;
  return ctx.global === "EDIT";
}

/**
 * Crear contingut amb un àmbit: municipal `altaveu = EDIT` a l'espai; sense
 * àmbit, global `altaveu = EDIT`. Importar YouTube arbitrari requereix a més
 * `altaveu.youtube` (globalYoutube); els plens municipals van pel camí del ple.
 */
export function potCrear(ctx: ContextAltaveu, espaiMunicipalId: string | null): boolean {
  if (espaiMunicipalId) return ctx.espais.get(espaiMunicipalId)?.nivell === "EDIT";
  return ctx.global === "EDIT";
}

export function potImportar(ctx: ContextAltaveu, origen: OrigenRecursTipus, espaiMunicipalId: string | null): boolean {
  if (!potCrear(ctx, espaiMunicipalId)) return false;
  if (origen === "YOUTUBE") return ctx.globalYoutube;
  if (origen === "DRIVE") return ctx.globalDriveExportar;
  if (origen === "PLE_MUNICIPAL") return !!espaiMunicipalId;
  return true;
}

/**
 * Seguretat (revisio-seguretat S12): les transcripcions dels plens municipals
 * (i tot el que en deriva: torns, cerca per paraula, subtítols generats) només
 * per a qui té el permís municipal `plens ≥ VIEW` a l'espai, a més d'Altaveu.
 */
export function potVeurePlens(ctx: ContextAltaveu, espaiMunicipalId: string | null | undefined): boolean {
  return !!espaiMunicipalId && !!ctx.espais.get(espaiMunicipalId)?.plens;
}

/** Espais on l'usuari té Altaveu però NO pot veure els plens (per excloure'n les transcripcions). */
export function espaisSensePlens(ctx: ContextAltaveu): string[] {
  return Array.from(ctx.espais.entries()).filter(([, e]) => !e.plens).map(([id]) => id);
}

/** La transcripció d'aquest recurs és visible? (només restringeix els trossos de plens municipals) */
export function transcripcioVisible(ctx: ContextAltaveu, r: { origenTipus?: string | null; espaiMunicipalId: string | null }): boolean {
  return r.origenTipus !== "PLE_MUNICIPAL" || potVeurePlens(ctx, r.espaiMunicipalId);
}

/** Filtre Prisma: exclou els recursos de ple municipal d'espais sense `plens`. */
export function filtreTranscripcionsVisibles(ctx: ContextAltaveu): Prisma.VideoRecursWhereInput {
  const sense = espaisSensePlens(ctx);
  return sense.length ? { NOT: { origenTipus: "PLE_MUNICIPAL", espaiMunicipalId: { in: sense } } } : {};
}

/** Rol d'un membre: només EDITOR o LECTOR */
export function esRolMembre(v: unknown): v is RolMembre {
  return v === "EDITOR" || v === "LECTOR";
}

// ─── Filtres Prisma ───────────────────────────────────────────────────────────

const CAP: { id: { in: string[] } } = { id: { in: [] } };

function espaisVisibles(ctx: ContextAltaveu): string[] {
  return Array.from(ctx.espais.entries()).filter(([, e]) => e.nivell !== "NONE").map(([id]) => id);
}

/** Projectes que l'usuari pot veure (mateixa lògica que nivellProjecte ≥ VIEW). */
export function filtreProjectesVisibles(ctx: ContextAltaveu): Prisma.VideoProjecteWhereInput {
  const or: Prisma.VideoProjecteWhereInput[] = [];
  const espais = espaisVisibles(ctx);
  if (espais.length) {
    or.push({
      espaiMunicipalId: { in: espais },
      OR: [{ visibilitat: { not: "PRIVAT" } }, { propietariId: ctx.userId }, { membres: { some: { userId: ctx.userId } } }],
    });
  }
  if (ctx.global !== "NONE") {
    const sense: Prisma.VideoProjecteWhereInput[] = [{ propietariId: ctx.userId }, { membres: { some: { userId: ctx.userId } } }];
    if (nivellAlMenys(ctx.globalOrganitzacio, "VIEW")) sense.push({ visibilitat: "ORGANITZACIO" });
    or.push({ espaiMunicipalId: null, OR: sense });
  }
  return or.length ? { OR: or } : CAP;
}

/** Recursos visibles per ells mateixos (biblioteca de l'usuari). */
export function filtreRecursosVisibles(ctx: ContextAltaveu): Prisma.VideoRecursWhereInput {
  const or: Prisma.VideoRecursWhereInput[] = [];
  const espais = espaisVisibles(ctx);
  if (espais.length) {
    or.push({ espaiMunicipalId: { in: espais }, OR: [{ visibilitat: { not: "PRIVAT" } }, { propietariId: ctx.userId }] });
  }
  if (nivellEntrada(ctx) !== "NONE") or.push({ espaiMunicipalId: null, origenTipus: "BIBLIOTECA" });
  if (ctx.global !== "NONE") {
    const sense: Prisma.VideoRecursWhereInput[] = [{ propietariId: ctx.userId }];
    if (nivellAlMenys(ctx.globalOrganitzacio, "VIEW")) sense.push({ visibilitat: "ORGANITZACIO" });
    or.push({ espaiMunicipalId: null, OR: sense });
  }
  return or.length ? { OR: or } : CAP;
}

// ─── Guards de les rutes /api/altaveu/** ──────────────────────────────────────

type Falla = { ok: false; response: Response };

/**
 * Guard d'entrada: 401 sense sessió; 404 si no té cap accés a Altaveu (no es
 * revela la secció); 403 si en té però no al nivell demanat.
 *
 *   const r = await requireAltaveuApi("EDIT");
 *   if (!r.ok) return r.response;
 */
export async function requireAltaveuApi(min: NivellAltaveu = "VIEW"): Promise<{ ok: true; ctx: ContextAltaveu; session: Session } | Falla> {
  const session = await auth();
  if (!session?.user) return { ok: false, response: errorResponse("No autenticat", "UNAUTHORIZED", 401) };
  const ctx = await contextAltaveu(session);
  const n = nivellEntrada(ctx);
  if (n === "NONE") return { ok: false, response: errorResponse("No trobat", "NOT_FOUND", 404) };
  if (!nivellAlMenys(n, min)) return { ok: false, response: errorResponse("No tens permís d'edició a Altaveu", "FORBIDDEN", 403) };
  return { ok: true, ctx, session };
}

const SELECT_PROJECTE_ACCES = {
  id: true,
  propietariId: true,
  espaiMunicipalId: true,
  visibilitat: true,
  membres: { select: { userId: true, rol: true } },
} satisfies Prisma.VideoProjecteSelect;

export type ProjecteAmbAcces = Prisma.VideoProjecteGetPayload<{ select: typeof SELECT_PROJECTE_ACCES }>;

/** Guard d'un projecte: 404 si no existeix o no el pot veure; 403 si el veu però no arriba a `min`. */
export async function requireProjecte(
  id: string,
  min: NivellAltaveu,
): Promise<{ ok: true; ctx: ContextAltaveu; session: Session; projecte: ProjecteAmbAcces; nivell: NivellAltaveu } | Falla> {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r;
  const noTrobat: Falla = { ok: false, response: errorResponse("Projecte no trobat", "NOT_FOUND", 404) };
  if (!ID_RE.test(id)) return noTrobat;
  const projecte = await prisma.videoProjecte.findUnique({ where: { id }, select: SELECT_PROJECTE_ACCES });
  if (!projecte) return noTrobat;
  const n = nivellProjecte(r.ctx, projecte);
  if (n === "NONE") return noTrobat;
  if (!nivellAlMenys(n, min)) return { ok: false, response: errorResponse("No pots editar aquest projecte", "FORBIDDEN", 403) };
  return { ok: true, ctx: r.ctx, session: r.session, projecte, nivell: n };
}

const SELECT_RECURS_ACCES = {
  id: true,
  propietariId: true,
  espaiMunicipalId: true,
  visibilitat: true,
  origenTipus: true,
} satisfies Prisma.VideoRecursSelect;

export type RecursAmbAcces = Prisma.VideoRecursGetPayload<{ select: typeof SELECT_RECURS_ACCES }>;

/**
 * Guard d'un recurs. Amb `projecteId`, si el recurs no és visible per ell
 * mateix, n'hi ha prou que sigui dins d'aquell projecte i que el projecte sigui
 * visible (només lectura: reproducció dins l'editor).
 */
export async function requireRecurs(
  id: string,
  min: NivellAltaveu,
  opcions: { projecteId?: string | null } = {},
): Promise<{ ok: true; ctx: ContextAltaveu; session: Session; recurs: RecursAmbAcces; nivell: NivellAltaveu; viaProjecte: boolean } | Falla> {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r;
  const noTrobat: Falla = { ok: false, response: errorResponse("Recurs no trobat", "NOT_FOUND", 404) };
  if (!ID_RE.test(id)) return noTrobat;
  const recurs = await prisma.videoRecurs.findUnique({ where: { id }, select: SELECT_RECURS_ACCES });
  if (!recurs) return noTrobat;
  let n = nivellRecurs(r.ctx, recurs);
  let viaProjecte = false;
  if (n === "NONE" && opcions.projecteId && ID_RE.test(opcions.projecteId)) {
    const p = await prisma.videoProjecte.findFirst({
      // El recurs és al projecte o és el logo de la seva marca (el visor el pinta)
      where: { id: opcions.projecteId, OR: [{ recursos: { some: { recursId: id } } }, { marca: { dades: { path: ["logoRecursId"], equals: id } } }] },
      select: SELECT_PROJECTE_ACCES,
    });
    // Seguretat (S13): si només hi és com a logo de la marca, ha de ser de l'àmbit del projecte
    // (sense àmbit o del mateix espai): mai el logo d'un altre municipi a través d'aquest projecte
    const ambitOk = !!p && (!recurs.espaiMunicipalId || recurs.espaiMunicipalId === p.espaiMunicipalId || (await prisma.videoProjecteRecurs.count({ where: { projecteId: p.id, recursId: id } })) > 0);
    if (p && ambitOk && nivellProjecte(r.ctx, p) !== "NONE") {
      n = "VIEW";
      viaProjecte = true;
    }
  }
  if (n === "NONE") return noTrobat;
  if (!nivellAlMenys(n, min)) return { ok: false, response: errorResponse("No pots modificar aquest recurs", "FORBIDDEN", 403) };
  return { ok: true, ctx: r.ctx, session: r.session, recurs, nivell: n, viaProjecte };
}
