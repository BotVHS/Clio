/**
 * Altaveu v3 · P7 (G1-G5) — regles pures de col·laboració i control.
 * Importable al client i al servidor (sense Prisma ni Node). Testejades a
 * __tests__/altaveu-p7-*.test.ts.
 *
 *  - Comentaris (G1): qui pot comentar, editar, eliminar i resoldre; arbre de fils.
 *  - Aprovació (G2): transicions d'estat i permisos per acció; exportació FINAL
 *    bloquejada si l'àmbit exigeix aprovació i la revisió no és l'aprovada.
 *  - Enllaços de revisió (G3): format del token i vigència.
 *  - Bloqueig suau (G4): batec, caducitat i «pren el control».
 *  - Calendari (G5): rangs de dates de les vistes.
 */

import { BLOQUEIG, TRANSICIONS_APROVACIO, type AccioAprovacio } from "../api-v3";
import type { NivellAltaveu } from "../acces";

// ─── G1 Comentaris ────────────────────────────────────────────────────────────

/** Qualsevol que veu el projecte hi pot comentar (els lectors també revisen). */
export function potComentar(nivell: NivellAltaveu): boolean {
  return nivell === "VIEW" || nivell === "EDIT";
}

/** Editar el text: només l'autor (amb compte). */
export function potEditarComentari(userId: string, c: { autorId: string | null }): boolean {
  return !!c.autorId && c.autorId === userId;
}

/** Eliminar: l'autor o qui pot editar el projecte (moderació, comentaris externs). */
export function potEliminarComentari(userId: string, nivell: NivellAltaveu, c: { autorId: string | null }): boolean {
  if (nivell === "NONE") return false;
  return potEditarComentari(userId, c) || nivell === "EDIT";
}

/** Resoldre o reobrir: qui pot editar el projecte o l'autor del fil. */
export function potResoldreComentari(userId: string, nivell: NivellAltaveu, c: { autorId: string | null }): boolean {
  if (nivell === "NONE") return false;
  return nivell === "EDIT" || potEditarComentari(userId, c);
}

/** Fils: arrels ordenades per temps i respostes per data. Les respostes òrfenes pugen a arrel. */
export function arbreComentaris<T extends { id: string; pareId: string | null; t: number; createdAt: string }>(llista: T[]): Array<T & { respostes: T[] }> {
  const ids = new Set(llista.map((c) => c.id));
  const arrels = llista.filter((c) => !c.pareId || !ids.has(c.pareId));
  const fills = new Map<string, T[]>();
  for (const c of llista) {
    if (!c.pareId || !ids.has(c.pareId)) continue;
    const l = fills.get(c.pareId) ?? [];
    l.push(c);
    fills.set(c.pareId, l);
  }
  return arrels
    .slice()
    .sort((a, b) => a.t - b.t || a.createdAt.localeCompare(b.createdAt))
    .map((a) => ({ ...a, respostes: (fills.get(a.id) ?? []).slice().sort((x, y) => x.createdAt.localeCompare(y.createdAt)) }));
}

/** Rang normalitzat d'un comentari (tFi > t; si no, sense rang). */
export function rangComentari(t: number, tFi: number | null | undefined): { t: number; tFi: number | null } {
  const a = Math.max(0, t);
  if (tFi == null || !Number.isFinite(tFi)) return { t: a, tFi: null };
  const b = Math.max(0, tFi);
  if (Math.abs(b - a) < 0.04) return { t: a, tFi: null };
  return b > a ? { t: a, tFi: b } : { t: b, tFi: a };
}

/**
 * Mencions del text «@Nom Cognom» a partir dels candidats (autocompletat): el
 * client envia els ids, però si el text ja no conté la menció, es descarta.
 */
export function mencionsDelText(text: string, candidats: Array<{ id: string; name: string }>): string[] {
  const out: string[] = [];
  for (const c of candidats) {
    if (!c.name) continue;
    if (text.includes(`@${c.name}`) && !out.includes(c.id)) out.push(c.id);
  }
  return out;
}

/** Consulta d'autocompletat després d'una «@» (fins al cursor) o null. */
export function consultaMencio(text: string, cursor: number): { inici: number; q: string } | null {
  const abans = text.slice(0, cursor);
  const m = abans.match(/(^|\s)@([^\s@]{0,40}(?: [^\s@]{0,40})?)$/);
  if (!m) return null;
  const q = m[2];
  return { inici: cursor - q.length - 1, q };
}

// ─── G2 Aprovació ─────────────────────────────────────────────────────────────

export type ErrorAprovacio = "TRANSICIO" | "PERMIS" | "COMENTARI" | "REVISIO";

/**
 * Valida una acció d'aprovació. ENVIA i RETIRA: qui pot editar; APROVA i
 * DEMANA_CANVIS: `altaveu.aprovar` (potAprovar); DEMANA_CANVIS exigeix un
 * comentari; REOBRE: qui pot editar o aprovar. APROVA s'aplica a la revisió
 * actual (si l'edició ha canviat mentre es revisava, cal tornar-la a mirar).
 */
export function validaAccioAprovacio(
  accio: AccioAprovacio,
  p: { estat: string; revisio: number },
  u: { nivell: NivellAltaveu; potAprovar: boolean },
  input: { comentari?: string | null; revisio: number },
): { ok: true; estat: string } | { ok: false; error: ErrorAprovacio } {
  const t = TRANSICIONS_APROVACIO[accio];
  if (!t) return { ok: false, error: "TRANSICIO" };
  const edita = u.nivell === "EDIT";
  const permis =
    accio === "ENVIA" || accio === "RETIRA" ? edita : accio === "APROVA" || accio === "DEMANA_CANVIS" ? u.potAprovar : edita || u.potAprovar;
  if (!permis) return { ok: false, error: "PERMIS" };
  if (!t.de.includes(p.estat)) return { ok: false, error: "TRANSICIO" };
  if (accio === "DEMANA_CANVIS" && !(input.comentari ?? "").trim()) return { ok: false, error: "COMENTARI" };
  if ((accio === "APROVA" || accio === "DEMANA_CANVIS") && input.revisio !== p.revisio) return { ok: false, error: "REVISIO" };
  return { ok: true, estat: t.a };
}

/** Desar l'edició d'un projecte APROVAT el torna a ESBORRANY (cal tornar-lo a aprovar). */
export function estatDespresDesar(estat: string, edicioCanviada: boolean): string {
  return edicioCanviada && estat === "APROVAT" ? "ESBORRANY" : estat;
}

/**
 * Es pot crear una exportació FINAL? Si l'àmbit exigeix aprovació, cal que el
 * projecte sigui APROVAT i que la revisió aprovada sigui la que s'exporta.
 */
export function exportPermesaPerAprovacio(exigida: boolean, p: { estat: string; aprovatRevisio: number | null; revisio: number }): boolean {
  if (!exigida) return true;
  return p.estat === "APROVAT" && p.aprovatRevisio === p.revisio;
}

/** Etiqueta curta d'un estat (insígnia; sense color per a ESBORRANY, revisio-ui §2.6). */
export const ETIQUETA_ESTAT: Record<string, string> = {
  ESBORRANY: "Esborrany",
  EN_REVISIO: "En revisió",
  CANVIS_DEMANATS: "Canvis demanats",
  APROVAT: "Aprovat",
  ARXIVAT: "Arxivat",
};

export const ETIQUETA_ACCIO: Record<AccioAprovacio, string> = {
  ENVIA: "Ha enviat a revisió",
  APROVA: "Ha aprovat",
  DEMANA_CANVIS: "Ha demanat canvis",
  RETIRA: "Ha retirat de revisió",
  REOBRE: "Ha reobert",
};

// ─── G3 Enllaços de revisió ───────────────────────────────────────────────────

/** Token en clar: 32 bytes en base64url (43 caràcters). */
export const TOKEN_REVISIO_RE = /^[A-Za-z0-9_-]{43}$/;

export function enllacVigent(e: { revocatAt: Date | string | null; caducaAt: Date | string }, ara: Date = new Date()): boolean {
  if (e.revocatAt) return false;
  return new Date(e.caducaAt).getTime() > ara.getTime();
}

/** Límits antispam dels comentaris externs (per IP i per enllaç). */
export const LIMIT_COMENTARIS_PUBLICS = { perIp: { max: 6, finestraMs: 10 * 60_000 }, perEnllac: { max: 60, finestraMs: 60 * 60_000 }, maxPerEnllac: 500 } as const;

/** Text sospitós d'spam (massa enllaços). */
export function semblaSpam(text: string): boolean {
  const enllacos = (text.match(/https?:\/\//gi) ?? []).length;
  return enllacos > 2;
}

// ─── G4 Bloqueig suau ─────────────────────────────────────────────────────────

export interface EstatBloqueigBd {
  bloqueigUsuariId: string | null;
  bloqueigSessio: string | null;
  bloqueigFins: Date | null;
}

export type ResultatBloqueig =
  | { tipus: "concedit"; nou: EstatBloqueigBd }
  | { tipus: "alliberat"; nou: EstatBloqueigBd }
  | { tipus: "ocupat"; actual: EstatBloqueigBd }
  | { tipus: "res"; actual: EstatBloqueigBd };

export const SESSIO_RE = /^[A-Za-z0-9_-]{8,64}$/;

export function bloqueigVigent(b: EstatBloqueigBd, ara: Date = new Date()): boolean {
  return !!b.bloqueigUsuariId && !!b.bloqueigFins && b.bloqueigFins.getTime() > ara.getTime();
}

/**
 * Batec del bloqueig. Lliure o caducat → es concedeix; la mateixa sessió → es
 * renova; una altra sessió (un altre usuari o una altra pestanya) → ocupat,
 * llevat que `pren` (confirmat a la UI). `allibera` només allibera la pròpia sessió.
 */
export function resolBloqueig(actual: EstatBloqueigBd, peticio: { userId: string; sessio: string; allibera?: boolean; pren?: boolean }, ara: Date = new Date()): ResultatBloqueig {
  const vigent = bloqueigVigent(actual, ara);
  const meu = vigent && actual.bloqueigUsuariId === peticio.userId && actual.bloqueigSessio === peticio.sessio;
  if (peticio.allibera) {
    if (meu) return { tipus: "alliberat", nou: { bloqueigUsuariId: null, bloqueigSessio: null, bloqueigFins: null } };
    return { tipus: "res", actual };
  }
  if (!vigent || meu || peticio.pren) {
    return { tipus: "concedit", nou: { bloqueigUsuariId: peticio.userId, bloqueigSessio: peticio.sessio, bloqueigFins: new Date(ara.getTime() + BLOQUEIG.duradaS * 1000) } };
  }
  return { tipus: "ocupat", actual };
}

/** Interval del batec del client (s): més curt que el del contracte per tolerar una pèrdua. */
export const BATEC_CLIENT_S = 20;

// ─── G5 Calendari ─────────────────────────────────────────────────────────────

export type VistaCalendari = "mes" | "setmana" | "llista";

/** Dilluns 00:00 (hora local) de la setmana de `d`. */
export function iniciSetmana(d: Date): Date {
  const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dia = (r.getDay() + 6) % 7;
  r.setDate(r.getDate() - dia);
  return r;
}

/** Rang [de, a) que mostra una vista (mes: setmanes senceres que el cobreixen). */
export function rangVista(vista: VistaCalendari, d: Date): { de: Date; a: Date } {
  if (vista === "setmana") {
    const de = iniciSetmana(d);
    const a = new Date(de);
    a.setDate(a.getDate() + 7);
    return { de, a };
  }
  if (vista === "llista") {
    const de = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const a = new Date(de);
    a.setDate(a.getDate() + 60);
    return { de, a };
  }
  const primer = new Date(d.getFullYear(), d.getMonth(), 1);
  const de = iniciSetmana(primer);
  const ultim = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  const a = iniciSetmana(ultim);
  if (a.getTime() < ultim.getTime()) a.setDate(a.getDate() + 7);
  return { de, a };
}

/** Xarxes suggerides (text lliure permès). Sense publicació automàtica. */
export const XARXES_CALENDARI = ["instagram", "tiktok", "youtube", "x", "facebook", "linkedin", "bluesky", "mastodon", "whatsapp", "telegram", "web"] as const;

export const NOM_XARXA: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  bluesky: "Bluesky",
  mastodon: "Mastodon",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  web: "Web",
};
