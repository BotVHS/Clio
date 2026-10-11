"use client";

/**
 * E12: plantilles de projecte completes (rèplica, resum del ple, compromís,
 * votació, entrevista, cita) i les desades per l'usuari o l'espai. En aplicar-ne
 * una, l'edició es substitueix per la plantilla (desfer ho recupera) i es
 * conserven els formats del projecte; les ranures s'omplen arrossegant-hi
 * mitjans i els camps (E4), a la pestanya «Camps» de l'inspector.
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PlantillaDetall, PlantillesResponse } from "@/lib/altaveu/api";
import type { Edicio } from "@/lib/altaveu/edicio";
import { PLANTILLES_PROJECTE, edicioPlantillaProjecte, type PlantillaProjecteId } from "@/lib/altaveu/grafics/plantilles-projecte";
import { marcaPlantillaOrigen } from "@/lib/altaveu/accions/grafics";
import { useEditor, type EditorCtxValue } from "../EditorContext";
import { BotoText, FOCUS } from "../ui";
import { altaveuFetch, missatge } from "./comuns";

/** Substitueix l'edició per una plantilla conservant els formats del projecte */
export function aplicaPlantilla(c: EditorCtxValue, plantilla: Edicio, origen: { id: string; nom: string }): void {
  c.ed.canvia(`Plantilla «${origen.nom}»`, (e) => {
    const p = marcaPlantillaOrigen(plantilla, origen);
    return { ...p, formatPrincipal: e.formatPrincipal, formats: e.formats.length ? e.formats : p.formats, fps: e.fps };
  });
  c.selecciona([]);
  c.setPestanya("p5.camps");
}

function teContingut(e: Edicio): boolean {
  return e.pistes.some((p) => p.clips.length > 0);
}

export function Plantilles() {
  const c = useEditor();
  const [confirma, setConfirma] = useState<string | null>(null);
  const desades = useQuery({ queryKey: ["altaveu", "plantilles"], queryFn: () => altaveuFetch<PlantillesResponse>("/api/altaveu/plantilles").then((r) => r.plantilles.filter((p) => !p.sistema)), staleTime: 60_000 });

  const aplica = async (clau: string, fes: () => Promise<void> | void) => {
    if (teContingut(c.e) && confirma !== clau) {
      setConfirma(clau);
      return;
    }
    setConfirma(null);
    try {
      await fes();
    } catch (err) {
      c.avisa(missatge(err), "error");
    }
  };

  const fila = (clau: string, nom: string, descripcio: string | null, fes: () => Promise<void> | void) => (
    <li key={clau}>
      <button
        type="button"
        disabled={!c.editable}
        onClick={() => aplica(clau, fes)}
        className={`w-full py-6 px-6 flex flex-col items-start gap-1 rounded-[4px] hover:bg-studio-4 text-left disabled:opacity-35 ${FOCUS}`}
      >
        <span className="text-[12px] text-studio-text">{nom}</span>
        {confirma === clau ? <span className="text-[11px] text-warn">Substitueix l&apos;edició actual · clic per confirmar</span> : descripcio && <span className="text-[11px] text-studio-text-3 line-clamp-2">{descripcio}</span>}
      </button>
    </li>
  );

  return (
    <div className="pb-10">
      <ul className="px-10 py-8 space-y-1">
        {PLANTILLES_PROJECTE.map((p) => fila(p.id, p.nom, p.descripcio, () => aplicaPlantilla(c, edicioPlantillaProjecte(p.id as PlantillaProjecteId, c.format), { id: p.id, nom: p.nom })))}
      </ul>
      {(desades.data?.length ?? 0) > 0 && (
        <>
          <h3 className="px-10 pb-4 text-[11px] font-semibold text-studio-text-2 border-t border-studio-line pt-8">Desades</h3>
          <ul className="px-10 space-y-1">
            {desades.data!.map((p) =>
              fila(p.id, p.nom, p.descripcio, async () => {
                const { plantilla } = await altaveuFetch<{ plantilla: PlantillaDetall }>(`/api/altaveu/plantilles/${encodeURIComponent(p.id)}?format=${encodeURIComponent(c.format)}`);
                aplicaPlantilla(c, plantilla.edicio, { id: p.id, nom: p.nom });
              }),
            )}
          </ul>
        </>
      )}
      <div className="px-10 pt-8">
        <BotoText onClick={() => c.dialegs.obre("p5.desa-plantilla")} disabled={!teContingut(c.e)}>
          Desa com a plantilla…
        </BotoText>
      </div>
    </div>
  );
}
