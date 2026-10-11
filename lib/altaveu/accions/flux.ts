/**
 * Accions d'edició del grup «flux» — paquet P6 (F1-F14 flux de treball).
 * Reducers i funcions purs (vegeu ./comuns.ts). ./index.ts les reexporta.
 */

import type { Clip, Edicio, Pista } from "../edicio";
import { duradaProjecte } from "../temps";

// ─── F3: comparació de versions ───────────────────────────────────────────────

export interface CanviClip {
  id: string;
  nom: string;
  pista: string;
  /** camps que han canviat (inici, durada, efectes, text…) */
  camps: string[];
}

export interface DiferenciesEdicio {
  iguals: boolean;
  duradaAbans: number;
  duradaDespres: number;
  clipsAfegits: Array<{ id: string; nom: string; pista: string }>;
  clipsEliminats: Array<{ id: string; nom: string; pista: string }>;
  clipsModificats: CanviClip[];
  pistesAfegides: string[];
  pistesEliminades: string[];
  transicions: { afegides: number; eliminades: number; modificades: number };
  marcadors: { afegits: number; eliminats: number; modificats: number };
  subtitols: { abans: number; despres: number; modificats: number };
  /** altres camps de l'edició que han canviat (format, fons, àudio màster…) */
  altres: string[];
}

function nomClip(c: Clip): string {
  if ("nom" in c && typeof c.nom === "string" && c.nom) return c.nom;
  if (c.tipus === "text" && "text" in c) return `«${String(c.text).slice(0, 24)}»`;
  return c.tipus;
}

function clipsPerId(e: Edicio): Map<string, { c: Clip; p: Pista }> {
  const m = new Map<string, { c: Clip; p: Pista }>();
  for (const p of e.pistes) for (const c of p.clips as Clip[]) m.set(c.id, { c, p });
  for (const s of e.sequencies ?? []) for (const p of s.pistes) for (const c of p.clips as Clip[]) m.set(c.id, { c, p });
  return m;
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function compara<T extends { id: string }>(a: T[], b: T[]): { afegides: number; eliminades: number; modificades: number } {
  const ma = new Map(a.map((x) => [x.id, x]));
  const mb = new Map(b.map((x) => [x.id, x]));
  let modificades = 0;
  for (const [id, x] of Array.from(mb)) if (ma.has(id) && !igual(ma.get(id), x)) modificades++;
  return { afegides: b.filter((x) => !ma.has(x.id)).length, eliminades: a.filter((x) => !mb.has(x.id)).length, modificades };
}

/** Resum de diferències d'`a` (versió) a `b` (actual) */
export function diferenciesEdicio(a: Edicio, b: Edicio): DiferenciesEdicio {
  const ca = clipsPerId(a);
  const cb = clipsPerId(b);
  const clipsAfegits = Array.from(cb.values()).filter((x) => !ca.has(x.c.id)).map((x) => ({ id: x.c.id, nom: nomClip(x.c), pista: x.p.nom }));
  const clipsEliminats = Array.from(ca.values()).filter((x) => !cb.has(x.c.id)).map((x) => ({ id: x.c.id, nom: nomClip(x.c), pista: x.p.nom }));
  const clipsModificats: CanviClip[] = [];
  for (const [id, x] of Array.from(cb)) {
    const y = ca.get(id);
    if (!y || igual(x.c, y.c)) continue;
    const claus = new Set([...Object.keys(x.c), ...Object.keys(y.c)]);
    const camps = Array.from(claus).filter((k) => !igual((x.c as unknown as Record<string, unknown>)[k], (y.c as unknown as Record<string, unknown>)[k]));
    if (x.p.id !== y.p.id) camps.push("pista");
    clipsModificats.push({ id, nom: nomClip(x.c), pista: x.p.nom, camps });
  }
  const pa = new Map(a.pistes.map((p) => [p.id, p]));
  const pb = new Map(b.pistes.map((p) => [p.id, p]));
  const subA = a.subtitols.linies ?? [];
  const subB = b.subtitols.linies ?? [];
  const altres = (["formatPrincipal", "formats", "fons", "fps", "audioMaster", "ducking", "barraProgres", "marca", "subtitols"] as const).filter((k) => (k === "subtitols" ? !igual({ ...a.subtitols, linies: [] }, { ...b.subtitols, linies: [] }) : !igual(a[k], b[k])));
  const subMod = subB.filter((l, i) => subA[i] && !igual(l, subA[i])).length;
  const d: DiferenciesEdicio = {
    iguals: false,
    duradaAbans: duradaProjecte(a),
    duradaDespres: duradaProjecte(b),
    clipsAfegits,
    clipsEliminats,
    clipsModificats,
    pistesAfegides: b.pistes.filter((p) => !pa.has(p.id)).map((p) => p.nom),
    pistesEliminades: a.pistes.filter((p) => !pb.has(p.id)).map((p) => p.nom),
    transicions: compara(a.transicions, b.transicions),
    marcadors: { ...(({ afegides, eliminades, modificades }) => ({ afegits: afegides, eliminats: eliminades, modificats: modificades }))(compara(a.marcadors, b.marcadors)) },
    subtitols: { abans: subA.length, despres: subB.length, modificats: subMod },
    altres,
  };
  d.iguals = !clipsAfegits.length && !clipsEliminats.length && !clipsModificats.length && !d.pistesAfegides.length && !d.pistesEliminades.length && !d.transicions.afegides && !d.transicions.eliminades && !d.transicions.modificades && !d.marcadors.afegits && !d.marcadors.eliminats && !d.marcadors.modificats && subA.length === subB.length && !subMod && !altres.length;
  return d;
}

const NOMS_CAMP: Record<string, string> = { inici: "posició", entrada: "entrada", sortida: "sortida", durada: "durada", efectes: "efectes", transform: "transformació", text: "text", estil: "estil", audio: "àudio", velocitat: "velocitat", mascares: "màscares", keyframes: "fotogrames clau", recursId: "mitjà", pista: "pista" };

/** Línies de text del resum (per a la UI i el lector de pantalla) */
export function textDiferencies(d: DiferenciesEdicio): string[] {
  if (d.iguals) return ["Sense diferències."];
  const out: string[] = [];
  const s = (n: number, u: string, p: string) => `${n} ${n === 1 ? u : p}`;
  if (Math.abs(d.duradaAbans - d.duradaDespres) > 0.01) out.push(`Durada: ${d.duradaAbans.toFixed(1)} s → ${d.duradaDespres.toFixed(1)} s`);
  if (d.clipsAfegits.length) out.push(`${s(d.clipsAfegits.length, "clip afegit", "clips afegits")}: ${d.clipsAfegits.slice(0, 5).map((c) => c.nom).join(", ")}`);
  if (d.clipsEliminats.length) out.push(`${s(d.clipsEliminats.length, "clip eliminat", "clips eliminats")}: ${d.clipsEliminats.slice(0, 5).map((c) => c.nom).join(", ")}`);
  for (const c of d.clipsModificats.slice(0, 8)) out.push(`${c.nom} (${c.pista}): ${c.camps.map((k) => NOMS_CAMP[k] ?? k).join(", ")}`);
  if (d.clipsModificats.length > 8) out.push(`… i ${d.clipsModificats.length - 8} clips més modificats`);
  if (d.pistesAfegides.length) out.push(`Pistes afegides: ${d.pistesAfegides.join(", ")}`);
  if (d.pistesEliminades.length) out.push(`Pistes eliminades: ${d.pistesEliminades.join(", ")}`);
  const t = d.transicions;
  if (t.afegides || t.eliminades || t.modificades) out.push(`Transicions: +${t.afegides} −${t.eliminades} ~${t.modificades}`);
  const m = d.marcadors;
  if (m.afegits || m.eliminats || m.modificats) out.push(`Marcadors: +${m.afegits} −${m.eliminats} ~${m.modificats}`);
  if (d.subtitols.abans !== d.subtitols.despres || d.subtitols.modificats) out.push(`Subtítols: ${d.subtitols.abans} → ${d.subtitols.despres} línies (${d.subtitols.modificats} modificades)`);
  if (d.altres.length) out.push(`Altres canvis: ${d.altres.join(", ")}`);
  return out;
}
