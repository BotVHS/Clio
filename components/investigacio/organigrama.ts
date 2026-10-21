"use client";

/**
 * «Obre a Organigrama»: converteix el graf d'una investigació en un organigrama nou
 * (vista de xarxa amb cercles, disposició manual amb les posicions actuals) perquè es
 * pugui retocar, anotar, compartir o exportar amb totes les eines de l'Organigrama.
 */

import type { Graf } from "@/lib/investigacio/graf";
import type { Posicions } from "@/lib/investigacio/disposicio";
import { DEFAULT_CONFIG, type OrgDocument, type OrgEdge, type OrgNode } from "@/lib/organigrama/types";

const MAX_NODES = 2000;
const MAX_ARESTES = 4000;
const ESCALA = 1.8;

export async function obreAOrganigrama(nom: string, graf: Graf, posicions: Posicions, visibles: Set<string>): Promise<string> {
  let nodes = graf.nodes.filter((n) => visibles.has(n.id) && posicions[n.id]);
  if (nodes.length > MAX_NODES) nodes = [...nodes].sort((a, b) => Number(b.origen) - Number(a.origen) || b.grau - a.grau).slice(0, MAX_NODES);
  const dins = new Set(nodes.map((n) => n.id));
  const ids = new Map(nodes.map((n, i) => [n.id, `n${i}`]));
  const carrecPrincipal = new Map<string, string>();
  for (const a of graf.arestes) if (!carrecPrincipal.has(a.source) && a.actiu) carrecPrincipal.set(a.source, a.carrecs[0]?.carrec ?? "");

  const orgNodes: OrgNode[] = nodes.map((n) => {
    const p = posicions[n.id];
    const position = { x: Math.round(p.x * ESCALA - 32), y: Math.round(p.y * ESCALA - 32) };
    const base = { id: ids.get(n.id)!, position };
    const comu = { nom: n.nom, datoscifSlug: n.slugs[0], ...(n.origen ? { color: "vermell" } : {}), ...(n.variants.length > 1 ? { notes: `Variants del nom: ${n.variants.join(" · ")}` } : {}), ...(n.marques.length ? { etiquetes: n.marques } : {}) };
    return n.tipus === "EMPRESA"
      ? { ...base, type: "empresa" as const, data: { ...comu, cif: n.cif ?? undefined, territori: n.municipi ?? undefined, inactiu: !!n.estatEmpresa && !/activ/i.test(n.estatEmpresa) } }
      : { ...base, type: "persona" as const, data: { ...comu, carrec: carrecPrincipal.get(n.id) ?? "", estat: "OCUPAT" as const } };
  });

  const orgEdges: OrgEdge[] = graf.arestes
    .filter((a) => dins.has(a.source) && dins.has(a.target))
    .sort((a, b) => Number(b.actiu) - Number(a.actiu) || b.pes - a.pes)
    .slice(0, MAX_ARESTES)
    .map((a, i) => ({
      id: `e${i}`,
      source: ids.get(a.source)!,
      target: ids.get(a.target)!,
      type: "org",
      data: {
        kind: "dependencia" as const,
        label: a.carrecs.slice(0, 2).map((c) => c.carrec).join(" · ") + (a.actiu ? "" : " (fi)"),
        routing: "straight" as const,
        arrow: "end" as const,
        ...(a.actiu ? {} : { color: "pissarra" }),
      },
    }));

  const doc: OrgDocument = {
    versio: 1,
    nodes: orgNodes,
    edges: orgEdges,
    config: { ...DEFAULT_CONFIG, cardStyle: "cercle", layoutMode: "manual", showMinimap: true, showLegend: false, grid: { ...DEFAULT_CONFIG.grid, snap: false, show: false } },
  };
  const r = await fetch("/api/organigrama", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nom: `Vinculacions: ${nom}`.slice(0, 120), descripcio: "Generat des del mòdul Investigació (dades de datoscif.es)", ambit: "ALTRE", dades: doc }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error ?? "No s'ha pogut crear l'organigrama (cal el permís d'edició d'Organigrama)");
  return j.id as string;
}
