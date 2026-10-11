/**
 * Altaveu v3 · G6 — avisos de manipulació per al manifest de procedència (P7).
 *
 * La font principal és A8 de P1 (`avisosManipulacio`, lib/altaveu/text/manipulacio.ts).
 * Aquest fitxer n'adapta el resultat al format de `ManifestProcedencia.avisos` i
 * hi afegeix les comprovacions mínimes que no depenen de la transcripció
 * (velocitat, revers, ordre cronològic alterat d'un mateix origen i marcadors
 * «avis»), de manera que el manifest sempre declara aquests canvis. Pur.
 */

import type { ManifestProcedencia } from "../api-v3";
import { esClipAmbTram, pistaPrincipal, type Clip, type Edicio } from "../edicio";
import { fiClip } from "../temps";

type Avis = ManifestProcedencia["avisos"][number];

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Comprovacions pròpies (no substitueixen A8: el complementen). */
export function avisosBasics(e: Edicio): Avis[] {
  const out: Avis[] = [];
  for (const p of e.pistes) {
    if (p.oculta) continue;
    for (const c of p.clips as Clip[]) {
      if (!esClipAmbTram(c) || c.tipus === "sequencia" || c.tipus === "multicam") continue;
      const fi = fiClip(c);
      if (c.revers) out.push({ tipus: "revers", inici: r3(c.inici), fi: r3(fi), text: "Fragment reproduït al revés" });
      if ((c.rampa && c.rampa.length >= 2) || Math.abs((c.velocitat || 1) - 1) > 0.01) {
        out.push({ tipus: "velocitat", inici: r3(c.inici), fi: r3(fi), text: c.rampa?.length ? "Velocitat variable" : `Velocitat ×${(c.velocitat || 1).toFixed(2).replace(/\.?0+$/, "")}` });
      }
    }
  }
  // Ordre cronològic alterat: a la pista principal, un tall d'un mateix origen anterior a l'anterior
  const pp = pistaPrincipal(e);
  if (pp) {
    const darrer = new Map<string, number>();
    const clips = (pp.clips as Clip[]).slice().sort((a, b) => a.inici - b.inici);
    for (const c of clips) {
      if (c.tipus !== "video" || !c.recursId) continue;
      const prev = darrer.get(c.recursId);
      if (prev != null && c.entrada < prev - 0.5) out.push({ tipus: "ordre", inici: r3(c.inici), fi: r3(fiClip(c)), text: "Fragment anterior en el temps a l'anterior del mateix origen" });
      darrer.set(c.recursId, Math.max(prev ?? -Infinity, c.sortida));
    }
  }
  for (const m of e.marcadors) {
    if (m.tipus !== "avis") continue;
    out.push({ tipus: /frase/i.test(m.nom) ? "frase-tallada" : "ordre", inici: r3(m.t), fi: r3(m.t + (m.durada ?? 0)), text: (m.nota || m.nom).slice(0, 200) });
  }
  return out;
}

/** Normalitza avisos d'altres fonts (A8) al format del manifest. */
export function normalitzaAvisos(llista: unknown): Avis[] {
  if (!Array.isArray(llista)) return [];
  const tipusValids = new Set(["ordre", "frase-tallada", "velocitat", "revers"]);
  const out: Avis[] = [];
  for (const x of llista) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const tipus = typeof o.tipus === "string" && tipusValids.has(o.tipus) ? (o.tipus as Avis["tipus"]) : "ordre";
    const inici = typeof o.inici === "number" ? o.inici : typeof o.t === "number" ? o.t : 0;
    const fi = typeof o.fi === "number" ? o.fi : inici;
    const text = typeof o.text === "string" ? o.text : typeof o.missatge === "string" ? o.missatge : typeof o.descripcio === "string" ? o.descripcio : "";
    if (!text) continue;
    out.push({ tipus, inici: r3(inici), fi: r3(fi), text: text.slice(0, 200) });
  }
  return out;
}

/** Sense duplicats (mateix tipus i inici: A8 té prioritat sobre les comprovacions bàsiques). */
function uneix(...llistes: Avis[][]): Avis[] {
  const vist = new Set<string>();
  const out: Avis[] = [];
  for (const l of llistes)
    for (const a of l) {
      const k = `${a.tipus}:${a.inici}`;
      if (vist.has(k)) continue;
      vist.add(k);
      out.push(a);
    }
  return out.sort((a, b) => a.inici - b.inici);
}

/** Avisos de l'edició per al manifest: A8 (si es passa) + comprovacions bàsiques. */
export function avisosEdicio(e: Edicio, a8?: unknown): Avis[] {
  return uneix(normalitzaAvisos(a8), avisosBasics(e));
}
