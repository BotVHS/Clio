/**
 * Altaveu v3 · P4 (D2, D6) — graf d'ffmpeg del mesclador (pistes → busos).
 * Servidor (pur: només construeix text de filtergraph). El crida la secció
 * «Àudio» de lib/altaveu/render/filtres.ts quan l'edició fa servir el
 * mesclador v3 (`usaMesclaV3`); si no, filtres.ts manté el graf v2 exacte.
 */

import { defEfecte, paramsAmbDefectes } from "../cataleg";
import type { Edicio, EfecteAplicat } from "../edicio";
import type { PartAudio } from "../render/planificador";
import { implEfecteAudio, type GrafApi } from "../render/registre";
import { dbALin, filtrePan } from "./dinamica";
import { busActiu, busAudible, busDePista, busPerId, pistaProcessada, type RolAudio } from "./mescla";

/** Aplica una cadena d'efectes d'àudio del registre a l'etiqueta `ent`; en retorna l'etiqueta de sortida */
export function aplicaEfectesAudio(g: GrafApi, ent: string, efectes: EfecteAplicat[] | undefined): string {
  let cur = ent;
  for (const ef of efectes ?? []) {
    const def = defEfecte(ef.efecte);
    const impl = implEfecteAudio(ef.efecte);
    if (!ef.actiu || !def || !impl || !def.aplicaA.includes("audio")) continue;
    const sort = g.etiqueta("ae");
    g.afegeix(impl.ffmpeg(paramsAmbDefectes(ef.efecte, ef.params), { ent: cur, sort, id: g.etiqueta("aei"), sr: 48000, anim: {} }));
    cur = sort;
  }
  return cur;
}

function cadena(g: GrafApi, ent: string, filtres: Array<string | null>): string {
  const fs = filtres.filter((x): x is string => !!x);
  if (!fs.length) return ent;
  const sort = g.etiqueta("am");
  g.afegeix(`[${ent}]${fs.join(",")}[${sort}]`);
  return sort;
}

/** Suma (amix sense normalitzar) d'etiquetes; amb una sola, la retorna tal qual */
export function suma(g: GrafApi, ents: string[]): string {
  if (ents.length === 1) return ents[0];
  const sort = g.etiqueta("am");
  g.afegeix(`${ents.map((x) => `[${x}]`).join("")}amix=inputs=${ents.length}:normalize=0:duration=longest:dropout_transition=0[${sort}]`);
  return sort;
}

/**
 * Mescla v3: panoràmica de cada clip → pista (efectes, panoràmica) → bus
 * (efectes, volum, panoràmica, silenci/solo) → suma. Retorna l'etiqueta de la
 * suma (o null si tot és silenciat) abans del màster.
 */
export function mesclaV3(g: GrafApi, e: Edicio, parts: Array<{ etiqueta: string; part: PartAudio }>): string | null {
  // 1. Clips → pistes
  const perPista = new Map<string, { pistaId: string; etiquetes: string[]; bus: string }>();
  const directes: Array<{ etiqueta: string; bus: string }> = [];
  for (const { etiqueta, part } of parts) {
    const c = part.clip;
    const bus = busDePista(e, part.pista, part.rol as RolAudio);
    if (!busAudible(e, bus)) {
      // Bus silenciat (o un altre en solo): la sortida del clip s'ha de consumir igualment
      g.afegeix(`[${etiqueta}]anullsink`);
      continue;
    }
    const l = cadena(g, etiqueta, [filtrePan(c.audio.pan)]);
    if (pistaProcessada(part.pista)) {
      const x = perPista.get(part.pista.id) ?? { pistaId: part.pista.id, etiquetes: [], bus };
      x.etiquetes.push(l);
      perPista.set(part.pista.id, x);
    } else directes.push({ etiqueta: l, bus });
  }
  for (const x of Array.from(perPista.values())) {
    const p = e.pistes.find((y) => y.id === x.pistaId);
    let l = suma(g, x.etiquetes);
    if (p && p.tipus === "audio") {
      l = aplicaEfectesAudio(g, l, p.efectes);
      l = cadena(g, l, [filtrePan(p.pan)]);
    }
    directes.push({ etiqueta: l, bus: x.bus });
  }
  // 2. Pistes → busos
  const perBus = new Map<string, string[]>();
  for (const d of directes) {
    const ls = perBus.get(d.bus) ?? [];
    ls.push(d.etiqueta);
    perBus.set(d.bus, ls);
  }
  const sortides: string[] = [];
  for (const [busId, ls] of Array.from(perBus.entries())) {
    const b = busPerId(e, busId);
    let l = suma(g, ls);
    if (b && busActiu(b)) {
      l = aplicaEfectesAudio(g, l, b.efectes);
      l = cadena(g, l, [Math.abs(b.volum) > 1e-6 ? `volume=${Math.round(dbALin(b.volum) * 1e6) / 1e6}` : null, filtrePan(b.pan)]);
    }
    sortides.push(l);
  }
  return sortides.length ? suma(g, sortides) : null;
}
