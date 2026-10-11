"use client";

/**
 * Inspector (320 px): pestanyes de text segons la selecció (revisio-ui §3.1),
 * sense rail d'icones ni capçaleres duplicades.
 *
 * v3: les pestanyes són els PANELLS del registre de l'editor
 * (components/altaveu/editor/registre: panellsPer). Els base conserven l'ordre
 * v2 per tipus de clip; cada funció nova hi afegeix els seus panells.
 */

import { trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { PANELLS, panellsPer, type SeleccioInspector } from "../registre";
import { pestanyesBase } from "../registre/base/panells";
import { Pestanyes } from "../ui";

/** Id d'una pestanya (panell del registre) */
export type IdPestanya = string;

/** Noms de les pestanyes (tots els panells del registre) */
const NOMS: Record<string, string> = Object.fromEntries(PANELLS.map((p) => [p.id, p.nom]));

/** @deprecated v2: pestanyes base d'una selecció (ara, `panellsPer` del registre) */
export function pestanyesPer(clip: Clip | null, principal: boolean, multi: boolean, transicio: boolean): IdPestanya[] {
  return pestanyesBase(clip, principal, multi, transicio);
}

export function useSeleccioInspector() {
  const { e, seleccio, transicioSel, pestanya } = useEditor();
  const f = seleccio.length === 1 ? trobaClip(e, seleccio[0]) : null;
  const clip = f?.clip ?? null;
  const principal = !!f && f.pista.tipus === "video" && f.pista.principal;
  const sel: SeleccioInspector = {
    e,
    clip,
    pista: f?.pista ?? null,
    principal,
    multi: seleccio.length > 1,
    transicio: transicioSel && e.transicions.some((t) => t.id === transicioSel) ? transicioSel : null,
  };
  const panells = panellsPer(sel);
  const disponibles = panells.map((p) => p.id);
  const activa: IdPestanya = pestanya && disponibles.includes(pestanya) ? pestanya : disponibles[0];
  return { clip, sel, panells, disponibles, activa };
}

export function ContingutPestanya({ id, sel }: { id: IdPestanya; sel: SeleccioInspector }) {
  const p = PANELLS.find((x) => x.id === id);
  if (!p) return null;
  const C = p.Component;
  return <C sel={sel} />;
}

export function Inspector() {
  const { setPestanya } = useEditor();
  const { sel, panells, activa } = useSeleccioInspector();
  return (
    <aside aria-label="Inspector" className="h-full flex flex-col bg-studio-1 min-w-0">
      <Pestanyes label="Inspector" valor={activa} opcions={panells.map((p) => ({ id: p.id, nom: p.nom }))} onChange={(id) => setPestanya(id)} />
      <div role="tabpanel" aria-label={NOMS[activa]} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {activa && <ContingutPestanya id={activa} sel={sel} />}
      </div>
    </aside>
  );
}

export { NOMS as NOMS_PESTANYES };
