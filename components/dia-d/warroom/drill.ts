/**
 * Dia D — agregació PURA per al drill-down de cobertura del war room (vegueria › comarca ›
 * municipi) a partir dels agregats per municipi. Testejat a __tests__/diad-ui-drill.test.ts.
 */

import type { AgregatCobertura, NivellAmbit } from "@/lib/diad-contracte";

export interface FilaCobertura {
  ref: string;
  etiqueta: string;
  nivell: NivellAmbit;
  meses: number;
  cobertes: number;
  assignades: number;
  senseInterventor: number;
  prioritariesSenseInterventor: number;
  percentatge: number;
}

/** Suma agregats agrupant per `clau(ref)`; recalcula el percentatge (assignades / meses). */
export function reagrupa(
  files: readonly AgregatCobertura[],
  clau: (ref: string) => string | null,
  nivell: NivellAmbit,
  etiqueta: (ref: string) => string
): FilaCobertura[] {
  const m = new Map<string, FilaCobertura>();
  for (const f of files) {
    const k = clau(f.ref);
    if (k === null) continue;
    const a = m.get(k) ?? { ref: k, etiqueta: etiqueta(k), nivell, meses: 0, cobertes: 0, assignades: 0, senseInterventor: 0, prioritariesSenseInterventor: 0, percentatge: 0 };
    a.meses += f.meses;
    a.cobertes += f.cobertes;
    a.assignades += f.assignades;
    a.senseInterventor += f.senseInterventor;
    a.prioritariesSenseInterventor += f.prioritariesSenseInterventor;
    m.set(k, a);
  }
  return ordenaPitjorPrimer(Array.from(m.values()).map((a) => ({ ...a, percentatge: a.meses ? Math.round((a.assignades / a.meses) * 1000) / 10 : 0 })));
}

/** Pitjor cobertura primer; a igualtat, més meses sense interventor primer. */
export function ordenaPitjorPrimer<T extends { percentatge: number; senseInterventor: number; etiqueta: string }>(files: T[]): T[] {
  return [...files].sort((a, b) => a.percentatge - b.percentatge || b.senseInterventor - a.senseInterventor || a.etiqueta.localeCompare(b.etiqueta, "ca"));
}

/** Total d'una llista de files. */
export function totalCobertura(files: readonly { meses: number; cobertes: number; assignades: number; senseInterventor: number }[]) {
  const t = files.reduce((s, f) => ({ meses: s.meses + f.meses, cobertes: s.cobertes + f.cobertes, assignades: s.assignades + f.assignades, senseInterventor: s.senseInterventor + f.senseInterventor }), {
    meses: 0,
    cobertes: 0,
    assignades: 0,
    senseInterventor: 0,
  });
  return { ...t, percentatge: t.meses ? Math.round((t.assignades / t.meses) * 1000) / 10 : 0 };
}
