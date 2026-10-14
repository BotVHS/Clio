/**
 * Dia D — proposta PURA d'assignació massiva: aparella meses sense interventor amb persones
 * sense assignació del mateix municipi (el criteri de proximitat que permet votar a la mesa
 * a les municipals, art. 79.1 LOREG). Prioritàries primer. Sense cap perfilat.
 * Testejat a __tests__/diad-ui-proposta.test.ts.
 */

export interface MesaProposta {
  id: string;
  codi: string;
  municipiIne: string;
  prioritaria: boolean;
  electors: number | null;
}

export interface PersonaProposta {
  id: string;
  nom: string;
  municipiIne: string | null;
  /** Mesa indicada a la importació: té preferència sobre l'aparellament per municipi */
  mesaPreferidaId?: string | null;
}

export interface Parella {
  mesa: MesaProposta;
  persona: PersonaProposta;
}

export interface Proposta {
  parelles: Parella[];
  mesesSensePersona: MesaProposta[];
  personesSobrants: PersonaProposta[];
}

export function proposaAssignacions(meses: readonly MesaProposta[], persones: readonly PersonaProposta[]): Proposta {
  const perMunicipi = new Map<string, PersonaProposta[]>();
  // 1) Preferències de la importació: la persona va a la mesa que indicava el fitxer.
  const parelles: Parella[] = [];
  const mesesPerId = new Map(meses.map((m) => [m.id, m]));
  const preassignades = new Set<string>();
  const mesesOcupades = new Set<string>();
  for (const p of persones) {
    const m = p.mesaPreferidaId ? mesesPerId.get(p.mesaPreferidaId) : undefined;
    if (!m || mesesOcupades.has(m.id)) continue;
    parelles.push({ mesa: m, persona: p });
    preassignades.add(p.id);
    mesesOcupades.add(m.id);
  }
  // 2) La resta, per municipi.
  for (const p of [...persones].filter((x) => !preassignades.has(x.id)).sort((a, b) => a.nom.localeCompare(b.nom, "ca"))) {
    if (!p.municipiIne) continue;
    const l = perMunicipi.get(p.municipiIne) ?? [];
    l.push(p);
    perMunicipi.set(p.municipiIne, l);
  }
  const ordenades = [...meses].filter((m) => !mesesOcupades.has(m.id)).sort((a, b) => Number(b.prioritaria) - Number(a.prioritaria) || (b.electors ?? 0) - (a.electors ?? 0) || a.codi.localeCompare(b.codi));
  const sense: MesaProposta[] = [];
  for (const m of ordenades) {
    const l = perMunicipi.get(m.municipiIne);
    const p = l?.shift();
    if (p) parelles.push({ mesa: m, persona: p });
    else sense.push(m);
  }
  const usades = new Set(parelles.map((x) => x.persona.id));
  return { parelles, mesesSensePersona: sense, personesSobrants: persones.filter((p) => !usades.has(p.id)) };
}

/** Executa tasques en sèrie informant del progrés (per a les accions en bloc). */
export async function enSerie<T>(
  items: readonly T[],
  fer: (item: T) => Promise<void>,
  onProgres: (fets: number, errors: { item: T; error: unknown }[]) => void,
  cancel?: () => boolean
): Promise<{ fets: number; errors: { item: T; error: unknown }[] }> {
  let fets = 0;
  const errors: { item: T; error: unknown }[] = [];
  for (const it of items) {
    if (cancel?.()) break;
    try {
      await fer(it);
    } catch (error) {
      errors.push({ item: it, error });
    }
    fets++;
    onProgres(fets, errors);
  }
  return { fets, errors };
}
