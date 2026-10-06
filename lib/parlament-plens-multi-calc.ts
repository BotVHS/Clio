/**
 * Indicadors objectius de l'anàlisi transversal calculats per Clio (part pura):
 * temps de paraula, sentit del vot i coincidències entre grups, atacs al grup
 * propi i balanç dels compromisos del Govern. La IA no els recalcula: els fa
 * servir per interpretar (equivalent de lib/municipi-plens-multi-calc.ts).
 */

import type { AnalisiSessio, EstatCompromis, MetriquesSessio, SentitVot } from "./parlament-plens-ia";

export interface CalculMulti {
  sessions: number;
  tempsPerGrup: Array<{ grupCodi: string; nom: string; segons: number; intervencions: number; sessions: number }>;
  governSegons: number;
  vots: Array<{ grupCodi: string; nom: string; favor: number; contra: number; abstencio: number; total: number }>;
  coincidencia: Array<{ grupA: string; grupB: string; percent: number; n: number }>;
  compromisos: { total: number; perEstat: Partial<Record<EstatCompromis, number>>; vencuts: number };
  atacs: { total: number; perGrup: Array<{ grupCodi: string; nom: string; n: number }> };
  oportunitats: number;
}

export interface EntradaCalcul {
  sessioId: string;
  analisi: AnalisiSessio;
  metriques: MetriquesSessio | null;
}

export function calculaMulti(
  entrades: EntradaCalcul[],
  compromisos: Array<{ estat: string; dataPrevista: Date | string | null }>,
  grups: Array<{ codi: string; nom: string; sigles: string | null }>,
  ara: Date = new Date()
): CalculMulti {
  const nom = new Map(grups.map((g) => [g.codi, g.sigles ?? g.nom]));
  const temps = new Map<string, { segons: number; intervencions: number; sessions: Set<string> }>();
  let governSegons = 0;
  for (const e of entrades) {
    if (!e.metriques) continue;
    governSegons += e.metriques.govern;
    for (const g of e.metriques.perGrup) {
      const t = temps.get(g.grupCodi) ?? { segons: 0, intervencions: 0, sessions: new Set<string>() };
      t.segons += g.segons;
      t.intervencions += g.intervencions;
      t.sessions.add(e.sessioId);
      temps.set(g.grupCodi, t);
    }
  }
  const vots = new Map<string, { favor: number; contra: number; abstencio: number; total: number }>();
  const parells = new Map<string, { iguals: number; n: number }>();
  for (const e of entrades) {
    for (const p of e.analisi.punts) {
      const vs = Object.entries(p.vots ?? {}) as Array<[string, SentitVot]>;
      for (const [g, s] of vs) {
        const v = vots.get(g) ?? { favor: 0, contra: 0, abstencio: 0, total: 0 };
        if (s === "FAVOR") v.favor++;
        else if (s === "CONTRA") v.contra++;
        else if (s === "ABSTENCIO") v.abstencio++;
        v.total++;
        vots.set(g, v);
      }
      const emesos = vs.filter(([, s]) => s === "FAVOR" || s === "CONTRA" || s === "ABSTENCIO");
      for (let i = 0; i < emesos.length; i++) {
        for (let j = i + 1; j < emesos.length; j++) {
          const [a, b] = [emesos[i], emesos[j]].sort((x, y) => x[0].localeCompare(y[0]));
          const k = `${a[0]}|${b[0]}`;
          const c = parells.get(k) ?? { iguals: 0, n: 0 };
          c.n++;
          if (a[1] === b[1]) c.iguals++;
          parells.set(k, c);
        }
      }
    }
  }
  const perEstat: Partial<Record<EstatCompromis, number>> = {};
  let vencuts = 0;
  for (const c of compromisos) {
    perEstat[c.estat as EstatCompromis] = (perEstat[c.estat as EstatCompromis] ?? 0) + 1;
    if (c.dataPrevista && new Date(c.dataPrevista).getTime() < ara.getTime() && (c.estat === "PENDENT_VERIFICACIO" || c.estat === "EN_CURS")) vencuts++;
  }
  const atacsPerGrup = new Map<string, number>();
  let atacs = 0;
  let oportunitats = 0;
  for (const e of entrades) {
    oportunitats += e.analisi.oportunitats.length;
    for (const a of e.analisi.atacs) {
      if (a.tipus === "ELOGI") continue;
      atacs++;
      if (a.deGrupCodi) atacsPerGrup.set(a.deGrupCodi, (atacsPerGrup.get(a.deGrupCodi) ?? 0) + 1);
    }
  }
  return {
    sessions: entrades.length,
    tempsPerGrup: Array.from(temps.entries())
      .map(([grupCodi, t]) => ({ grupCodi, nom: nom.get(grupCodi) ?? grupCodi, segons: t.segons, intervencions: t.intervencions, sessions: t.sessions.size }))
      .sort((a, b) => b.segons - a.segons),
    governSegons,
    vots: Array.from(vots.entries()).map(([grupCodi, v]) => ({ grupCodi, nom: nom.get(grupCodi) ?? grupCodi, ...v })).sort((a, b) => b.total - a.total),
    coincidencia: Array.from(parells.entries())
      .filter(([, c]) => c.n > 0)
      .map(([k, c]) => {
        const [grupA, grupB] = k.split("|");
        return { grupA, grupB, percent: Math.round((c.iguals / c.n) * 100), n: c.n };
      })
      .sort((a, b) => b.percent - a.percent || b.n - a.n),
    compromisos: { total: compromisos.length, perEstat, vencuts },
    atacs: { total: atacs, perGrup: Array.from(atacsPerGrup.entries()).map(([grupCodi, n]) => ({ grupCodi, nom: nom.get(grupCodi) ?? grupCodi, n })).sort((a, b) => b.n - a.n) },
    oportunitats,
  };
}
