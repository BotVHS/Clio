"use client";

/**
 * Inspector (320 px): pestanyes de text segons la selecció (revisio-ui §3.1),
 * sense rail d'icones ni capçaleres duplicades.
 */

import { trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { Pestanyes } from "../ui";
import { PanellAnimacio, PanellAudio, PanellClip, PanellEfectes, PanellMascares, PanellRetol, PanellSeleccio, PanellText, PanellTransicio } from "./PanellsClip";
import { PanellMarcadors, PanellMescla, PanellProjecte, PanellSubtitols } from "./PanellsProjecte";

export type IdPestanya = "clip" | "efectes" | "audio" | "mascares" | "animacio" | "text" | "retol" | "transicio" | "seleccio" | "projecte" | "subtitols" | "mescla" | "marcadors";

const NOMS: Record<IdPestanya, string> = {
  clip: "Clip",
  efectes: "Efectes",
  audio: "Àudio",
  mascares: "Màscares",
  animacio: "Animació",
  text: "Text",
  retol: "Rètol",
  transicio: "Transició",
  seleccio: "Selecció",
  projecte: "Projecte",
  subtitols: "Subtítols",
  mescla: "Mescla",
  marcadors: "Marcadors",
};

/** Pestanyes disponibles per a la selecció actual */
export function pestanyesPer(clip: Clip | null, principal: boolean, multi: boolean, transicio: boolean): IdPestanya[] {
  if (transicio) return ["transicio"];
  if (multi) return ["seleccio"];
  if (!clip) return ["projecte", "subtitols", "mescla", "marcadors"];
  switch (clip.tipus) {
    case "video":
      return principal ? ["clip", "efectes", "audio", "mascares"] : ["clip", "efectes", "audio", "mascares", "animacio"];
    case "imatge":
      return principal ? ["clip", "efectes", "mascares"] : ["clip", "efectes", "mascares", "animacio"];
    case "fotograma":
      return ["clip", "efectes", "mascares"];
    case "color":
      return ["clip"];
    case "audio":
      return ["audio", "clip"];
    case "text":
      return ["text", "animacio", "clip"];
    case "retol":
      return ["retol", "clip"];
    case "adhesiu":
      return ["clip", "animacio"];
  }
}

export function useSeleccioInspector() {
  const { e, seleccio, transicioSel, pestanya } = useEditor();
  const f = seleccio.length === 1 ? trobaClip(e, seleccio[0]) : null;
  const clip = f?.clip ?? null;
  const principal = !!f && f.pista.tipus === "video" && f.pista.principal;
  const disponibles = pestanyesPer(clip, principal, seleccio.length > 1, !!transicioSel && e.transicions.some((t) => t.id === transicioSel));
  const activa: IdPestanya = pestanya && (disponibles as string[]).includes(pestanya) ? (pestanya as IdPestanya) : disponibles[0];
  return { clip, disponibles, activa };
}

export function ContingutPestanya({ id, clip }: { id: IdPestanya; clip: Clip | null }) {
  const { transicioSel } = useEditor();
  switch (id) {
    case "clip":
      return clip ? <PanellClip clip={clip} /> : null;
    case "efectes":
      return clip ? <PanellEfectes clip={clip} /> : null;
    case "audio":
      return clip && (clip.tipus === "video" || clip.tipus === "audio") ? <PanellAudio clip={clip} /> : null;
    case "mascares":
      return clip ? <PanellMascares clip={clip} /> : null;
    case "animacio":
      return clip ? <PanellAnimacio clip={clip} /> : null;
    case "text":
      return clip?.tipus === "text" ? <PanellText clip={clip} /> : null;
    case "retol":
      return clip?.tipus === "retol" ? <PanellRetol clip={clip} /> : null;
    case "transicio":
      return transicioSel ? <PanellTransicio id={transicioSel} /> : null;
    case "seleccio":
      return <PanellSeleccio />;
    case "projecte":
      return <PanellProjecte />;
    case "subtitols":
      return <PanellSubtitols />;
    case "mescla":
      return <PanellMescla />;
    case "marcadors":
      return <PanellMarcadors />;
  }
}

export function Inspector() {
  const { setPestanya } = useEditor();
  const { clip, disponibles, activa } = useSeleccioInspector();
  return (
    <aside aria-label="Inspector" className="h-full flex flex-col bg-studio-1 min-w-0">
      <Pestanyes label="Inspector" valor={activa} opcions={disponibles.map((id) => ({ id, nom: NOMS[id] }))} onChange={(id) => setPestanya(id)} />
      <div role="tabpanel" aria-label={NOMS[activa]} className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <ContingutPestanya id={activa} clip={clip} />
      </div>
    </aside>
  );
}

export { NOMS as NOMS_PESTANYES };
