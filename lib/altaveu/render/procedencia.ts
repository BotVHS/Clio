/**
 * Altaveu v3 · G6 — procedència de les exportacions (P7). NOMÉS servidor.
 *
 * A cada exportació FINAL:
 *  - `-metadata title/comment/description` a l'MP4 (`metadadesProcedencia`):
 *    ple i data, moments d'origen, autors, edicions i avisos de manipulació (A8);
 *  - un manifest JSON (`ManifestProcedencia`) al costat de l'MP4
 *    (`<exportId>.manifest.json`, `VideoExport.manifestPath`) i un resum a
 *    `VideoExport.procedencia`, que es descarrega des de
 *    GET /api/altaveu/exportacions/[id]/manifest i se'n mostra un resum a la
 *    pàgina pública de revisió (G3).
 *
 * El manifest es construeix (pur) des de l'edició EXPANDIDA que s'ha
 * renderitzat (`gr.edicio`) i dels recursos: per a cada clip amb mitjà, el tros
 * de la sortida i el tros de l'origen (temps del recurs = temps del ple).
 */

import crypto from "crypto";
import { enllacVideoPle } from "../../municipi-plens";
import fs from "fs";
import fsp from "fs/promises";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../prisma";
import type { FormatClip } from "../base";
import { clipsDeTotesLesSequencies, esClipAmbTram, recursDeClip, trobaSequencia, type Clip, type Edicio } from "../edicio";
import { fiClip, tLiniaDe, tRecursDe } from "../temps";
import { comentariProcedencia, type ManifestProcedencia, type TrosProcedencia } from "../api-v3";
import { avisosEdicio } from "./procedencia-avisos";
import { avisosManipulacio } from "../text/manipulacio";
import type { Transcripcions } from "../text/paraules";
import type { SegmentContext } from "../base";

export { comentariProcedencia };

// ─── Recursos ─────────────────────────────────────────────────────────────────

export interface RecursProcedencia {
  id: string;
  tipus: string;
  nom: string;
  origenTipus: string;
  origenRef: string | null;
  origenMeta: unknown;
  ple?: { titol: string | null; dataPle: Date | null; youtubeId: string | null; youtubeUrl?: string | null; font?: string | null } | null;
}

function meta(r: RecursProcedencia): Record<string, unknown> {
  return r.origenMeta && typeof r.origenMeta === "object" && !Array.isArray(r.origenMeta) ? (r.origenMeta as Record<string, unknown>) : {};
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/**
 * Seguretat (revisio-seguretat S9): només URL http(s). Les URL del manifest es
 * mostren com a enllaços (també a la revisió pública sense compte): un
 * `javascript:` de les metadades seria XSS.
 */
export function urlSegura(u: unknown): string | null {
  if (typeof u !== "string" || u.length > 2000) return null;
  try {
    const x = new URL(u.trim());
    return x.protocol === "https:" || x.protocol === "http:" ? x.toString() : null;
  } catch {
    return null;
  }
}

/** Descripció llegible de l'origen d'un recurs (títol i data del ple, URL, autor…). */
export function descripcioRecurs(r: RecursProcedencia): { descripcio: string; url: string | null } {
  const d = descripcioRecursCrua(r);
  return { descripcio: d.descripcio, url: urlSegura(d.url) };
}

function descripcioRecursCrua(r: RecursProcedencia): { descripcio: string; url: string | null } {
  const m = meta(r);
  const data = r.ple?.dataPle ? r.ple.dataPle.toISOString().slice(0, 10) : str(m.dataPle)?.slice(0, 10) ?? str(m.data)?.slice(0, 10) ?? null;
  const yt = r.ple?.youtubeId ?? str(m.youtubeId);
  switch (r.origenTipus) {
    case "PLE_MUNICIPAL": {
      const titol = r.ple?.titol ?? str(m.titol) ?? r.nom;
      const url = r.ple?.youtubeId ? enllacVideoPle({ ...r.ple, youtubeId: r.ple.youtubeId }) : yt ? `https://youtu.be/${yt}` : str(m.youtubeUrl);
      return { descripcio: [titol, data].filter(Boolean).join(" · "), url };
    }
    case "PLE_PARLAMENT":
      return { descripcio: [str(m.titol) ?? r.nom, data].filter(Boolean).join(" · "), url: str(m.url) };
    case "YOUTUBE":
      return { descripcio: `YouTube · ${str(m.titol) ?? r.nom}`, url: str(r.origenRef) ?? (yt ? `https://youtu.be/${yt}` : null) };
    case "ARXIU_EXTERN":
      return { descripcio: [str(m.font) ?? "Arxiu extern", str(m.autor)].filter(Boolean).join(" · "), url: str(m.urlPagina) ?? str(m.url) };
    case "BIBLIOTECA":
      return { descripcio: `Biblioteca · ${r.nom}`, url: null };
    case "GRAVACIO":
      return { descripcio: `Veu en off · ${r.nom}`, url: null };
    case "DRIVE":
      return { descripcio: `Arxius · ${r.nom}`, url: null };
    default:
      return { descripcio: r.nom, url: null };
  }
}

/** Llicències de tercers declarades a l'origen (música, arxiu extern, biblioteca). */
export function llicenciesRecursos(recursos: RecursProcedencia[]): ManifestProcedencia["llicencies"] {
  const out: ManifestProcedencia["llicencies"] = [];
  for (const r of recursos) {
    const m = meta(r);
    const llicencia = str(m.llicencia) ?? str(m.license) ?? (r.origenTipus === "ARXIU_EXTERN" ? str(m.font) : null);
    if (!llicencia) continue;
    out.push({ element: r.nom, llicencia, ...(str(m.autor) ? { autor: str(m.autor)! } : {}), ...(urlSegura(str(m.urlPagina) ?? str(m.url)) ? { url: urlSegura(str(m.urlPagina) ?? str(m.url))! } : {}) });
  }
  return out;
}

// ─── Trossos ──────────────────────────────────────────────────────────────────

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Trossos de la sortida que vénen de cada recurs (ordenats per temps). */
export function trossosProcedencia(e: Edicio, recursos: Map<string, RecursProcedencia>): TrosProcedencia[] {
  const out: TrosProcedencia[] = [];
  /**
   * Recorre unes pistes en temps LOCAL (de la línia o d'una seqüència niada): només el tram
   * [a, b] és visible, i `aSortida` converteix el temps local en temps de la sortida.
   * Les seqüències niades es recorren recursivament (abans es perdien al manifest).
   */
  const visita = (pistes: Edicio["pistes"], a: number, b: number, aSortida: (t: number) => number, profunditat: number) => {
    for (const p of pistes) {
      if (p.oculta) continue;
      for (const c of p.clips as Clip[]) {
        const inici = Math.max(c.inici, a);
        const fi = Math.min(fiClip(c), b);
        if (fi - inici < 0.001) continue;
        if (c.tipus === "sequencia") {
          const q = profunditat < 8 ? trobaSequencia(e, c.sequenciaId) : null;
          if (!q) continue;
          const sa = tRecursDe(c, inici);
          const sb = tRecursDe(c, fi);
          visita(q.pistes, Math.min(sa, sb), Math.max(sa, sb), (t) => aSortida(tLiniaDe(c, t)), profunditat + 1);
          continue;
        }
        const rid = recursDeClip(c);
        if (!rid) continue;
        const r = recursos.get(rid);
        if (!r) continue;
        let oi = 0;
        let of = 0;
        if (esClipAmbTram(c) && c.tipus !== "multicam") {
          const x = tRecursDe(c, inici);
          const y = tRecursDe(c, fi);
          oi = Math.min(x, y);
          of = Math.max(x, y);
        } else if (c.tipus === "fotograma") {
          oi = of = c.tRecurs;
        }
        const si = aSortida(inici);
        const sf = aSortida(fi);
        const d = descripcioRecurs(r);
        out.push({ inici: r3(Math.min(si, sf)), fi: r3(Math.max(si, sf)), recursId: r.id, origenTipus: r.origenTipus, descripcio: d.descripcio, origenInici: r3(oi), origenFi: r3(of), url: d.url });
      }
    }
  };
  visita(e.pistes, -Infinity, Infinity, (t) => t, 0);
  return out.sort((a, b) => a.inici - b.inici || a.fi - b.fi).slice(0, 500);
}

// ─── Manifest ─────────────────────────────────────────────────────────────────

export interface EntradaManifest {
  exportId: string;
  projecteId: string;
  titol: string;
  exportatAt: Date;
  format: FormatClip;
  durada: number;
  sha256: string | null;
  /** edició EXPANDIDA que s'ha renderitzat */
  edicio: Edicio;
  recursos: RecursProcedencia[];
  autors: ManifestProcedencia["autors"];
  aprovacio: ManifestProcedencia["aprovacio"];
  /** A8 (P1): avisos de manipulació; si no es passen, es calculen amb `avisosEdicio` */
  avisos?: ManifestProcedencia["avisos"];
}

export function construeixManifest(x: EntradaManifest): ManifestProcedencia {
  const perId = new Map(x.recursos.map((r) => [r.id, r]));
  const usats = new Set<string>();
  const trossos = trossosProcedencia(x.edicio, perId);
  for (const t of trossos) usats.add(t.recursId);
  return {
    versio: 1,
    generador: "Clio · Altaveu",
    exportId: x.exportId,
    projecteId: x.projecteId,
    titol: x.titol,
    exportatAt: x.exportatAt.toISOString(),
    format: x.format,
    durada: r3(x.durada),
    sha256: x.sha256,
    autors: x.autors,
    aprovacio: x.aprovacio,
    trossos,
    avisos: (x.avisos ?? avisosEdicio(x.edicio)).slice(0, 200),
    llicencies: llicenciesRecursos(x.recursos.filter((r) => usats.has(r.id))),
  };
}

function hms(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/**
 * Metadades de l'MP4: `title`, `comment` (≤ 500, `comentariProcedencia`) i
 * `description` (≤ 2000): moments d'origen, autors, edicions i avisos.
 */
export function metadadesProcedencia(m: ManifestProcedencia): { titol: string; comentari: string; descripcio: string } {
  const moments = m.trossos
    .filter((t) => t.origenFi > t.origenInici)
    .slice(0, 12)
    .map((t) => `${t.descripcio} ${hms(t.origenInici)}–${hms(t.origenFi)}`);
  const autors = m.autors.map((a) => `${a.name} (${a.rol})`).filter((x) => x.trim());
  const edicions = new Set(m.trossos.map((t) => t.recursId)).size;
  const parts = [
    `Fonts: ${moments.length ? moments.join("; ") : "material propi"}`,
    (() => {
      const urls = Array.from(new Set(m.trossos.map((t) => t.url).filter((u): u is string => !!u))).slice(0, 3);
      return urls.length ? `Origen: ${urls.join(" ")}` : null;
    })(),
    autors.length ? `Autoria: ${autors.join(", ")}` : null,
    `Edició: ${m.trossos.length} talls de ${edicions} ${edicions === 1 ? "font" : "fonts"}`,
    m.aprovacio?.estat === "APROVAT" ? `Aprovat${m.aprovacio.per ? ` per ${m.aprovacio.per}` : ""}${m.aprovacio.at ? ` el ${m.aprovacio.at.slice(0, 10)}` : ""}` : null,
    m.avisos.length ? `Avisos de muntatge: ${m.avisos.slice(0, 6).map((a) => a.text).join("; ")}` : "Sense avisos de muntatge",
    `Exportat amb Clio · Altaveu el ${m.exportatAt.slice(0, 10)}`,
  ].filter(Boolean);
  return {
    titol: m.titol.slice(0, 200),
    comentari: comentariProcedencia(m),
    descripcio: parts.join(" · ").replace(/[\r\n]+/g, " ").slice(0, 2000),
  };
}

/** Resum curt (pàgina pública de revisió): fonts, data i avisos. Sense ids ni noms interns. */
export interface ResumProcedenciaPublica {
  exportatAt: string;
  fonts: Array<{ descripcio: string; url: string | null; moments: Array<[number, number]> }>;
  avisos: string[];
  aprovat: boolean;
}

export function resumPublic(m: ManifestProcedencia): ResumProcedenciaPublica {
  const fonts = new Map<string, ResumProcedenciaPublica["fonts"][number]>();
  for (const t of m.trossos) {
    const f = fonts.get(t.descripcio) ?? { descripcio: t.descripcio, url: urlSegura(t.url), moments: [] };
    if (t.origenFi > t.origenInici && f.moments.length < 20) f.moments.push([t.origenInici, t.origenFi]);
    fonts.set(t.descripcio, f);
  }
  return { exportatAt: m.exportatAt, fonts: Array.from(fonts.values()).slice(0, 20), avisos: m.avisos.slice(0, 20).map((a) => a.text), aprovat: m.aprovacio?.estat === "APROVAT" };
}

export function esManifest(v: unknown): v is ManifestProcedencia {
  return !!v && typeof v === "object" && (v as ManifestProcedencia).versio === 1 && Array.isArray((v as ManifestProcedencia).trossos);
}

// ─── Servidor ─────────────────────────────────────────────────────────────────

export async function sha256Fitxer(abs: string): Promise<string | null> {
  try {
    const h = crypto.createHash("sha256");
    await new Promise<void>((resolve, reject) => {
      const s = fs.createReadStream(abs);
      s.on("data", (d) => h.update(d));
      s.on("end", () => resolve());
      s.on("error", reject);
    });
    return h.digest("hex");
  } catch {
    return null;
  }
}

export async function escriuManifest(abs: string, m: ManifestProcedencia): Promise<void> {
  await fsp.writeFile(abs, `${JSON.stringify(m, null, 2)}\n`, "utf8");
}

/** Camí relatiu del manifest al costat de l'MP4 (`…/exports/<id>.mp4` → `…/exports/<id>.manifest.json`). */
export function camiManifest(mp4Rel: string): string {
  return mp4Rel.replace(/\.mp4$/i, "") + ".manifest.json";
}

export const SELECT_RECURS_PROCEDENCIA = {
  id: true,
  tipus: true,
  nom: true,
  origenTipus: true,
  origenRef: true,
  origenMeta: true,
  ple: { select: { titol: true, dataPle: true, youtubeId: true, youtubeUrl: true, font: true } },
} satisfies Prisma.VideoRecursSelect;

/** Dades del projecte per al manifest (autors i aprovació). */
export async function contextManifest(
  projecteId: string,
  exportadorId: string | null,
): Promise<{ autors: ManifestProcedencia["autors"]; aprovacio: ManifestProcedencia["aprovacio"] }> {
  const p = (await prisma.videoProjecte.findUnique({
    where: { id: projecteId },
    select: { propietariId: true, editorId: true, estat: true, aprovatPerId: true, aprovatAt: true },
  })) as { propietariId: string | null; editorId: string | null; estat: string; aprovatPerId: string | null; aprovatAt: Date | null } | null;
  if (!p) return { autors: [], aprovacio: null };
  const rols: Array<[string | null, ManifestProcedencia["autors"][number]["rol"]]> = [
    [p.propietariId, "propietari"],
    [p.editorId, "editor"],
    [exportadorId, "exportador"],
    [p.estat === "APROVAT" ? p.aprovatPerId : null, "aprovador"],
  ];
  const ids = Array.from(new Set(rols.map(([id]) => id).filter((x): x is string => !!x)));
  const noms = new Map((ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name ?? ""]));
  const autors = rols.filter(([id]) => !!id).map(([id, rol]) => ({ id: id!, name: noms.get(id!) ?? "", rol }));
  const aprovacio = { estat: p.estat, per: p.aprovatPerId ? noms.get(p.aprovatPerId) ?? null : null, at: p.aprovatAt?.toISOString() ?? null };
  return { autors, aprovacio: p.estat === "APROVAT" || p.aprovatAt ? aprovacio : { estat: p.estat, per: null, at: null } };
}

// ─── Integració amb la feina de render (feina.ts) ─────────────────────────────

/**
 * Abans del render: manifest (sense sha256) i metadades de l'MP4.
 */
export async function preparaProcedencia(
  exp: { id: string; projecteId: string; autorId: string | null; format: FormatClip },
  titol: string,
  gr: { edicio: Edicio; durada: number },
  avisosA8?: unknown,
): Promise<{ manifest: ManifestProcedencia; metadades: { titol: string; comentari: string; descripcio: string } }> {
  // També els recursos de dins de les seqüències niades (trossosProcedencia les recorre)
  const ids = Array.from(new Set(clipsDeTotesLesSequencies(gr.edicio).map(recursDeClip).filter((x): x is string => !!x)));
  const [recursos, ctx] = await Promise.all([
    ids.length ? prisma.videoRecurs.findMany({ where: { id: { in: ids } }, select: SELECT_RECURS_PROCEDENCIA }) : Promise.resolve([] as RecursProcedencia[]),
    contextManifest(exp.projecteId, exp.autorId),
  ]);
  const manifest = construeixManifest({
    exportId: exp.id,
    projecteId: exp.projecteId,
    titol,
    exportatAt: new Date(),
    format: exp.format,
    durada: gr.durada,
    sha256: null,
    edicio: gr.edicio,
    recursos,
    autors: ctx.autors,
    aprovacio: ctx.aprovacio,
    avisos: avisosEdicio(gr.edicio, avisosA8 ?? (await avisosA8DeLEdicio(gr.edicio, ids))),
  });
  return { manifest, metadades: metadadesProcedencia(manifest) };
}

/**
 * Després del render: sha256 de l'MP4 i `<exportId>.manifest.json` al costat.
 * Retorna els camps de VideoExport (`procedencia`, `manifestPath`).
 */
export async function finalitzaProcedencia(manifest: ManifestProcedencia, mp4Rel: string, resol: (rel: string) => string): Promise<{ procedencia: Prisma.InputJsonValue; manifestPath: string }> {
  const sha256 = await sha256Fitxer(resol(mp4Rel));
  const m: ManifestProcedencia = { ...manifest, sha256 };
  const manifestPath = camiManifest(mp4Rel);
  await escriuManifest(resol(manifestPath), m);
  return { procedencia: m as unknown as Prisma.InputJsonValue, manifestPath };
}

/** Transcripció desada al recurs (SegmentContext[] o { segments }). */
function segmentsDe(raw: unknown): SegmentContext[] | null {
  const l = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { segments?: unknown }).segments) ? (raw as { segments: unknown[] }).segments : null;
  return l ? (l.filter((x) => !!x && typeof x === "object" && typeof (x as SegmentContext).start === "number") as SegmentContext[]) : null;
}

/** A8 (P1): avisos de manipulació amb les transcripcions dels recursos (frases tallades). */
async function avisosA8DeLEdicio(e: Edicio, recursIds: string[]): Promise<unknown> {
  try {
    const rows = recursIds.length ? await prisma.videoRecurs.findMany({ where: { id: { in: recursIds } }, select: { id: true, transcripcio: true } }) : [];
    const t: Transcripcions = {};
    for (const r of rows) {
      const segs = segmentsDe(r.transcripcio);
      if (segs?.length) t[r.id] = { segments: segs };
    }
    return avisosManipulacio(e, t);
  } catch {
    return [];
  }
}
