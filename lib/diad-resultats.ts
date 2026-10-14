/**
 * Dia D — agregació de resultats (recompte propi vs provisional/oficial) i simulació
 * d'escons (NOMÉS servidor). Ús intern: no s'han de difondre resultats abans d'hora (N-05)
 * ni presentar la mostra com a resultat oficial.
 */

import type { DiaDCandidatura, DiaDEleccio } from "@prisma/client";
import { prisma } from "./prisma";
import { parametresRepartiment, potDifondreResultats, projeccioMostra, repartimentDHondt } from "./diad-core";
import { configMunicipis } from "./diad";
import { indexaRecomptes, type RecompteAmbLinies } from "./diad-warroom";
import { resolAmbitMunicipi } from "./diad-territori";
import { NOM_PROVINCIA } from "./diad-core";
import type { ResultatAgregat, ResultatCircumscripcio, ResultatsResposta, SimulacioEscons } from "./diad-contracte";

function agrega(rs: RecompteAmbLinies[], cands: DiaDCandidatura[], electorsMesa: Map<string, number | null>): ResultatAgregat {
  const vots = new Map<string, number>();
  let electors = 0;
  let votants = 0;
  let nuls = 0;
  let blanc = 0;
  for (const r of rs) {
    electors += r.electors ?? electorsMesa.get(r.mesaId) ?? 0;
    votants += r.votants;
    nuls += r.nuls;
    blanc += r.blanc;
    for (const l of r.linies) vots.set(l.candidaturaId, (vots.get(l.candidaturaId) ?? 0) + l.vots);
  }
  const valids = blanc + Array.from(vots.values()).reduce((a, b) => a + b, 0);
  return {
    meses: rs.length,
    electors,
    votants,
    nuls,
    blanc,
    valids,
    candidatures: cands
      .filter((c) => vots.has(c.id))
      .map((c) => ({ candidaturaId: c.id, sigles: c.sigles, propia: c.propia, vots: vots.get(c.id) ?? 0, percentatge: valids ? Math.round(((vots.get(c.id) ?? 0) / valids) * 10000) / 100 : 0 }))
      .sort((a, b) => b.vots - a.vots),
  };
}

function simula(eleccio: DiaDEleccio, ag: ResultatAgregat | null, circ: { municipiIne?: string; provincia?: string }, poblacio: number | null, regidors: number | null): SimulacioEscons | null {
  if (!ag || !ag.candidatures.length) return null;
  const p = parametresRepartiment(eleccio.tipus, { ...circ, poblacio, regidors });
  if (!p) return null;
  const r = repartimentDHondt(ag.candidatures.map((c) => ({ id: c.candidaturaId, vots: c.vots })), p.escons, { blanc: ag.blanc, llindarPct: p.llindarPct });
  const sigles = new Map(ag.candidatures.map((c) => [c.candidaturaId, c.sigles]));
  return {
    escons: p.escons,
    llindarPct: p.llindarPct,
    llindarVots: Math.ceil(r.llindarVots),
    repartiment: ag.candidatures.map((c) => ({ candidaturaId: c.candidaturaId, sigles: c.sigles, escons: r.escons[c.candidaturaId] ?? 0, ...r.marges[c.candidaturaId] })),
    ultimEsco: r.ultimEsco ? sigles.get(r.ultimEsco) ?? r.ultimEsco : null,
    seguentEsco: r.seguentEsco ? sigles.get(r.seguentEsco) ?? r.seguentEsco : null,
    margeUltimEsco: r.quocientUltim != null && r.quocientSeguent != null ? Math.round((r.quocientUltim - r.quocientSeguent) * 10) / 10 : null,
  };
}

export async function construeixResultats(eleccio: DiaDEleccio, filtre: { municipiIne?: string | null } = {}, now = new Date()): Promise<ResultatsResposta> {
  const [meses, cands, recomptes] = await Promise.all([
    prisma.diaDMesa.findMany({ where: { eleccioId: eleccio.id, ...(filtre.municipiIne ? { municipiIne: filtre.municipiIne } : {}) }, select: { id: true, municipiIne: true, provincia: true, electors: true } }),
    prisma.diaDCandidatura.findMany({ where: { eleccioId: eleccio.id }, orderBy: { ordre: "asc" } }),
    prisma.diaDRecompte.findMany({
      where: { mesa: { eleccioId: eleccio.id, ...(filtre.municipiIne ? { municipiIne: filtre.municipiIne } : {}) } },
      select: { mesaId: true, font: true, electors: true, votants: true, nuls: true, blanc: true, valids: true, linies: { select: { candidaturaId: true, vots: true } } },
    }),
  ]);
  const { propi, provisional, oficial } = indexaRecomptes(recomptes as RecompteAmbLinies[]);
  const electorsMesa = new Map(meses.map((m) => [m.id, m.electors]));
  const perMunicipi = eleccio.tipus === "MUNICIPALS";
  const perProvincia = eleccio.tipus === "PARLAMENT" || eleccio.tipus === "GENERALS";
  const clau = (m: { municipiIne: string; provincia: string }) => (perMunicipi ? m.municipiIne : perProvincia ? m.provincia : "TOT");
  const grups = new Map<string, string[]>();
  for (const m of meses) grups.set(clau(m), [...(grups.get(clau(m)) ?? []), m.id]);
  const cfgMun = configMunicipis(eleccio);

  const circumscripcions: ResultatCircumscripcio[] = [];
  for (const [ref, ids] of Array.from(grups.entries())) {
    const candsCirc = perMunicipi ? cands.filter((c) => c.ambitIne === "" || c.ambitIne === ref) : cands;
    const sel = (m: Map<string, RecompteAmbLinies>) => ids.map((id) => m.get(id)).filter((x): x is RecompteAmbLinies => !!x);
    const propiAg = agrega(sel(propi), candsCirc, electorsMesa);
    const provSel = sel(provisional);
    const ofSel = sel(oficial);
    const provAg = provSel.length ? agrega(provSel, candsCirc, electorsMesa) : null;
    const ofAg = ofSel.length ? agrega(ofSel, candsCirc, electorsMesa) : null;
    const diferenciesPp = provAg
      ? propiAg.candidatures.map((c) => {
          const p = provAg.candidatures.find((x) => x.candidaturaId === c.candidaturaId);
          return { candidaturaId: c.candidaturaId, sigles: c.sigles, pp: Math.round((c.percentatge - (p?.percentatge ?? 0)) * 100) / 100, vots: c.vots - (p?.vots ?? 0) };
        })
      : [];
    const mesesAmbDiscrepancia = ids.filter((id) => {
      const a = propi.get(id);
      const b = provisional.get(id);
      if (!a || !b) return false;
      if (a.votants !== b.votants || a.nuls !== b.nuls || a.blanc !== b.blanc) return true;
      const vb = new Map(b.linies.map((l) => [l.candidaturaId, l.vots]));
      return a.linies.some((l) => (vb.get(l.candidaturaId) ?? 0) !== l.vots);
    });
    const amb = perMunicipi ? resolAmbitMunicipi(ref) : null;
    const etiqueta = perMunicipi ? amb?.nom ?? ref : perProvincia ? NOM_PROVINCIA[ref] ?? ref : "Total";
    circumscripcions.push({
      ref,
      etiqueta,
      propi: propiAg,
      provisional: provAg,
      oficial: ofAg,
      diferenciesPp,
      simulacio: simula(eleccio, ofAg ?? provAg ?? (propiAg.meses ? propiAg : null), perMunicipi ? { municipiIne: ref } : { provincia: ref }, cfgMun[ref]?.poblacio ?? amb?.poblacio ?? null, cfgMun[ref]?.regidors ?? null),
      mesesAmbDiscrepancia,
    });
  }
  circumscripcions.sort((a, b) => b.propi.meses - a.propi.meses || a.etiqueta.localeCompare(b.etiqueta));
  const totes = (m: Map<string, RecompteAmbLinies>) => Array.from(m.values());
  const propia = cands.find((c) => c.propia);
  const mostra = totes(propi).map((r) => ({ valids: Math.max(0, r.votants - r.nuls), vots: propia ? r.linies.find((l) => l.candidaturaId === propia.id)?.vots ?? 0 : 0 }));
  const proj = propia ? projeccioMostra(mostra, { totalMeses: meses.length }) : null;
  const ambPropi = propi.size;
  return {
    generatAt: now.toISOString(),
    difusioPermesa: potDifondreResultats(eleccio, now),
    avis: "Ús intern. El recompte propi només inclou les meses amb dades i no és un resultat oficial. Les anomalies no són prova d'irregularitat.",
    coberturaMostra: { meses: meses.length, ambRecomptePropi: ambPropi, percentatge: meses.length ? Math.round((ambPropi / meses.length) * 1000) / 10 : 0 },
    total: {
      propi: agrega(totes(propi), cands, electorsMesa),
      provisional: provisional.size ? agrega(totes(provisional), cands, electorsMesa) : null,
      oficial: oficial.size ? agrega(totes(oficial), cands, electorsMesa) : null,
    },
    circumscripcions,
    projeccio: proj && propia ? { candidaturaId: propia.id, ...proj } : null,
  };
}
