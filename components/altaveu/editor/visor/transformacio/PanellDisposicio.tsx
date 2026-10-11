"use client";

/**
 * Pestanya «Disposició» de l'inspector (registre «p8.disposicio»): els camps
 * numèrics equivalents a la manipulació directa al visor (posició, escala,
 * rotació, mida de la font, amplada màxima, mida de les formes, zoom de
 * l'enquadre) de l'element seleccionat, o dels subtítols i el logo sense
 * selecció. Mateixes regles que el visor (fotogrames clau al capçal si la
 * propietat està animada): lib/altaveu/accions/transformacio.ts.
 */

import { fixaValorElement, modeElement, valorsElement, type CampElement, type ElementVisor, type ModeElement } from "@/lib/altaveu/accions/transformacio";
import { PROPS_TRANSFORM } from "@/lib/altaveu/accions-edicio";
import { trobaClip } from "@/lib/altaveu/edicio";
import { useEditor, useTemps } from "../../EditorContext";
import type { SeleccioInspector } from "../../registre/tipus";
import { BotoText, CampNumeric, Fila, Seccio } from "../../ui";
import { ctxManipulacioDe } from "./CapaTransformacio";

interface DefCamp {
  camp: CampElement;
  etiqueta: string;
  min: number;
  max: number;
  pas: number;
  factor?: number;
  decimals?: number;
  unitat: string;
}

const X: DefCamp = { camp: "x", etiqueta: "Posició X", min: -1, max: 2, pas: 0.001, factor: 100, decimals: 1, unitat: "%" };
const Y: DefCamp = { camp: "y", etiqueta: "Posició Y", min: -1, max: 2, pas: 0.001, factor: 100, decimals: 1, unitat: "%" };
const ESCALA: DefCamp = { camp: "escala", etiqueta: "Escala", min: 0.05, max: 8, pas: 0.001, factor: 100, decimals: 1, unitat: "%" };
const ROT: DefCamp = { camp: "rotacio", etiqueta: "Rotació", min: -180, max: 180, pas: 0.1, decimals: 1, unitat: "°" };
const MIDA: DefCamp = { camp: "mida", etiqueta: "Mida de la font", min: 12, max: 240, pas: 0.5, decimals: 1, unitat: "px" };
const AMPLE: DefCamp = { camp: "ampladaMax", etiqueta: "Amplada màxima", min: 0.1, max: 1, pas: 0.005, factor: 100, decimals: 1, unitat: "%" };

function campsDe(mode: ModeElement): DefCamp[] {
  switch (mode) {
    case "encaix":
      return [
        { ...X, etiqueta: "Enquadre X", min: 0, max: 1 },
        { ...Y, etiqueta: "Enquadre Y", min: 0, max: 1 },
        { camp: "zoom", etiqueta: "Zoom", min: 1, max: 3, pas: 0.01, decimals: 2, unitat: "×" },
      ];
    case "transform":
      return [X, Y, ESCALA, ROT];
    case "capa-mida":
      return [X, Y, { camp: "amplada", etiqueta: "Amplada", min: 2, max: 4000, pas: 1, decimals: 0, unitat: "px" }, { camp: "alcada", etiqueta: "Alçada", min: 2, max: 4000, pas: 1, decimals: 0, unitat: "px" }, ROT];
    case "text":
      return [X, Y, MIDA, AMPLE, ESCALA, ROT];
    case "subtitols":
      return [{ ...X, etiqueta: "Ancoratge X", min: 0, max: 1 }, { ...Y, min: 0.02, max: 0.98 }, MIDA, AMPLE];
    case "retol":
      return [{ ...X, etiqueta: "Vora esquerra", min: -0.5, max: 1.5 }, { ...Y, etiqueta: "Vora inferior", min: -0.5, max: 1.5 }, { ...ESCALA, min: 0.3, max: 4 }];
    case "logo":
      return [{ ...X, min: 0, max: 1 }, { ...Y, min: 0, max: 1 }, { ...ESCALA, min: 0.1, max: 5 }];
    default:
      return [];
  }
}

/** Camps de disposició d'un element del visor (al format actiu) */
export function CampsDisposicio({ el }: { el: ElementVisor }) {
  const c = useEditor();
  const { e, ed, rep, format, editable } = c;
  const clip = el.tipus === "clip" ? (trobaClip(e, el.clipId)?.clip ?? null) : null;
  const animat = !!clip?.keyframes && PROPS_TRANSFORM.some((p) => clip.keyframes?.[p]?.length);
  // Només se subscriu al capçal si hi ha animació (rendiment)
  const t = useTemps(rep, 15, animat);
  const ctx = { ...ctxManipulacioDe(c, el), t };
  const mode = modeElement(e, el, format, { fontEncaix: !!ctx.encaix });
  const v = valorsElement(e, el, ctx);
  if (!v) return null;
  const clau = el.tipus === "clip" ? el.clipId : el.tipus;
  const canvia = (camp: CampElement, valor: number | null, etiqueta: string) =>
    ed.canvia(etiqueta, (x) => fixaValorElement(x, el, camp, valor, { ...ctxManipulacioDe({ ...c, e: x }, el), t: rep.t }), `disposicio:${clau}:${camp}`);
  const valorDe = (camp: CampElement): number | null | undefined =>
    camp === "x" ? v.x : camp === "y" ? v.y : camp === "escala" ? v.escala : camp === "rotacio" ? v.rotacio : camp === "mida" ? v.mida : camp === "ampladaMax" ? v.ampladaMax : camp === "amplada" ? v.amplada : camp === "alcada" ? v.alcada : v.zoom;
  return (
    <>
      {campsDe(mode).map((d) => {
        const valor = valorDe(d.camp);
        const f = d.factor ?? 1;
        const id = `disp-${clau}-${d.camp}`;
        if (d.camp === "ampladaMax" && mode === "subtitols" && valor == null)
          return (
            <Fila key={d.camp} etiqueta={d.etiqueta}>
              <BotoText onClick={() => canvia("ampladaMax", 0.9, "Amplada dels subtítols")}>Automàtica · limita-la</BotoText>
            </Fila>
          );
        if (valor == null) return null;
        return (
          <Fila
            key={d.camp}
            etiqueta={d.etiqueta}
            htmlFor={id}
            onRestableix={d.camp === "ampladaMax" && mode === "subtitols" ? () => canvia("ampladaMax", null, "Amplada dels subtítols") : undefined}
          >
            <CampNumeric
              id={id}
              label={`${d.etiqueta} (${format})`}
              valor={valor * f}
              min={d.min * f}
              max={d.max * f}
              pas={d.pas * f}
              decimals={d.decimals ?? 1}
              unitat={d.unitat}
              disabled={!editable}
              onChange={(n) => canvia(d.camp, n / f, d.etiqueta)}
              onFinal={() => ed.tancaGrup()}
            />
          </Fila>
        );
      })}
    </>
  );
}

export function PanellDisposicio({ sel }: { sel: SeleccioInspector }) {
  const { format, e, projecte } = useEditor();
  if (sel.clip) {
    return (
      <Seccio titol={`Disposició · ${format}`}>
        <CampsDisposicio el={{ tipus: "clip", clipId: sel.clip.id }} />
        <p className="py-4 text-[11px] text-studio-text-3">També es pot moure, escalar i girar directament a la previsualització.</p>
      </Seccio>
    );
  }
  return (
    <>
      <Seccio titol={`Subtítols · ${format}`}>
        <CampsDisposicio el={{ tipus: "subtitols" }} />
      </Seccio>
      {e.marca.logo && projecte.marca?.dades?.logoRecursId && (
        <Seccio titol={`Logo · ${format}`}>
          <CampsDisposicio el={{ tipus: "logo" }} />
        </Seccio>
      )}
    </>
  );
}
