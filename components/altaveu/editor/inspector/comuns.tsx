"use client";

/**
 * Peces comunes de l'Inspector: fila de propietat animable (◆ al capçal,
 * auto-key, ◀ ▶ entre fotogrames clau) i ajudants per modificar el clip.
 */

import { useCallback } from "react";
import { actualitzaClip, alternaAnimacio, alternaKeyframe, canviaPropietat, keyframesVeins, teKeyframe, valorBase, valorPropietat } from "@/lib/altaveu/accions-edicio";
import { trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { useEditor, useTemps } from "../EditorContext";
import { CampNumeric, ControlKeyframe, Fila } from "../ui";

/** Modifica el clip (amb agrupació opcional a l'historial) */
export function useActualitzaClip(clipId: string) {
  const { ed } = useEditor();
  return useCallback(
    (etiqueta: string, fn: (c: Clip) => void, clau?: string) => ed.canvia(etiqueta, (x) => actualitzaClip(x, clipId, fn), clau ? `${clipId}:${clau}` : undefined),
    [ed, clipId],
  );
}

/** Fila d'una propietat numèrica animable */
export function PropAnimable({
  clip,
  prop,
  etiqueta,
  min,
  max,
  pas,
  decimals = 2,
  unitat,
  factor = 1,
  defecte,
}: {
  clip: Clip;
  prop: string;
  etiqueta: string;
  min: number;
  max: number;
  pas: number;
  decimals?: number;
  unitat?: string;
  /** factor de visualització (p. ex. 100 per a %) */
  factor?: number;
  defecte?: number;
}) {
  const { ed, rep, editable } = useEditor();
  const animat = !!clip.keyframes?.[prop]?.length;
  // Sense animació el valor no depèn del capçal: no cal re-renderitzar a cada fotograma
  const t = useTemps(rep, 15, animat);
  const tRel = Math.max(0, t - clip.inici);
  const valor = valorPropietat(clip, prop, tRel);
  const estat = !animat ? "cap" : teKeyframe(clip, prop, tRel) ? "aqui" : "animat";
  const veins = animat ? keyframesVeins(clip, tRel, prop) : { anterior: null, seguent: null };
  const id = `p-${clip.id}-${prop}`;
  const modificat = defecte != null && !animat && Math.abs(valorBase(clip, prop) - defecte) > 1e-6;
  return (
    <Fila
      etiqueta={etiqueta}
      htmlFor={id}
      modificat={modificat}
      onRestableix={defecte != null ? () => ed.canvia(`Restableix ${etiqueta.toLowerCase()}`, (x) => canviaPropietat(x, clip.id, prop, defecte, tRel)) : undefined}
    >
      <CampNumeric
        id={id}
        label={etiqueta}
        valor={valor * factor}
        min={min * factor}
        max={max * factor}
        pas={pas * factor}
        decimals={decimals}
        unitat={unitat}
        disabled={!editable}
        onChange={(v) =>
          ed.canvia(
            etiqueta,
            (x) => {
              const f = trobaClip(x, clip.id);
              if (!f) return x;
              return canviaPropietat(x, clip.id, prop, v / factor, Math.max(0, rep.t - f.clip.inici));
            },
            `prop:${clip.id}:${prop}`,
          )
        }
        onFinal={() => ed.tancaGrup()}
      />
      {editable && (
        <ControlKeyframe
          estat={estat}
          label={etiqueta}
          onAlterna={() =>
            ed.canvia(estat === "cap" ? `Anima ${etiqueta.toLowerCase()}` : "Fotograma clau", (x) => {
              const f = trobaClip(x, clip.id);
              if (!f) return x;
              const tr = Math.max(0, rep.t - f.clip.inici);
              return estat === "cap" ? alternaAnimacio(x, clip.id, prop, tr) : alternaKeyframe(x, clip.id, prop, tr);
            })
          }
          onAnterior={veins.anterior != null ? () => rep.seek(clip.inici + veins.anterior!) : null}
          onSeguent={veins.seguent != null ? () => rep.seek(clip.inici + veins.seguent!) : null}
        />
      )}
    </Fila>
  );
}

export function Buit({ children }: { children: React.ReactNode }) {
  return <p className="px-10 py-12 text-[12px] text-studio-text-3">{children}</p>;
}
