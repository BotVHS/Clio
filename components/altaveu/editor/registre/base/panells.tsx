"use client";

/**
 * Panells BASE de l'inspector (v2), migrats al registre (contracte v3). L'ordre
 * de les pestanyes depèn del tipus de clip (el mateix que tenia `pestanyesPer`).
 * Propietari: coordinació. Les funcions noves NO afegeixen panells aquí sinó al
 * seu paquet.
 */

import type { Clip } from "@/lib/altaveu/edicio";
import { PanellAnimacio, PanellAudio, PanellClip, PanellEfectes, PanellMascares, PanellRetol, PanellSeleccio, PanellText, PanellTransicio } from "../../inspector/PanellsClip";
import { PanellMarcadors, PanellMescla, PanellProjecte, PanellSubtitols } from "../../inspector/PanellsProjecte";
import type { PanellInspector, SeleccioInspector } from "../tipus";

/** Pestanyes v2 per a una selecció (en ordre) */
export function pestanyesBase(clip: Clip | null, principal: boolean, multi: boolean, transicio: boolean): string[] {
  if (transicio) return ["transicio"];
  if (multi) return ["seleccio"];
  if (!clip) return ["projecte", "subtitols", "mescla", "marcadors"];
  switch (clip.tipus) {
    case "video":
    case "sequencia":
    case "multicam":
      return principal ? ["clip", "efectes", "audio", "mascares"] : ["clip", "efectes", "audio", "mascares", "animacio"];
    case "imatge":
      return principal ? ["clip", "efectes", "mascares"] : ["clip", "efectes", "mascares", "animacio"];
    case "fotograma":
      return ["clip", "efectes", "mascares"];
    case "color":
      return ["clip"];
    case "ajust":
      return ["efectes", "mascares", "clip"];
    case "audio":
      return ["audio", "clip"];
    case "text":
      return ["text", "animacio", "clip"];
    case "retol":
      return ["retol", "clip"];
    case "adhesiu":
      return ["clip", "animacio"];
    case "capa":
      return ["clip", "animacio"];
  }
}

const sel = (s: SeleccioInspector) => pestanyesBase(s.clip, s.principal, s.multi, !!s.transicio);

/** Panell base: disponible i ordenat segons `pestanyesBase` (ordre 10, 20, 30…) */
function base(id: string, nom: string, Component: PanellInspector["Component"]): PanellInspector {
  return {
    id,
    nom,
    ordre: 0,
    disponible: (s) => sel(s).includes(id),
    Component,
  };
}

/** Ordre efectiu d'un panell base per a una selecció */
export function ordreBase(id: string, s: SeleccioInspector): number | null {
  const i = sel(s).indexOf(id);
  return i < 0 ? null : (i + 1) * 10;
}

export const PANELLS_BASE: PanellInspector[] = [
  base("clip", "Clip", ({ sel }) => (sel.clip ? <PanellClip clip={sel.clip} /> : null)),
  base("efectes", "Efectes", ({ sel }) => (sel.clip ? <PanellEfectes clip={sel.clip} /> : null)),
  base("audio", "Àudio", ({ sel }) => (sel.clip && (sel.clip.tipus === "video" || sel.clip.tipus === "audio") ? <PanellAudio clip={sel.clip} /> : null)),
  base("mascares", "Màscares", ({ sel }) => (sel.clip ? <PanellMascares clip={sel.clip} /> : null)),
  base("animacio", "Animació", ({ sel }) => (sel.clip ? <PanellAnimacio clip={sel.clip} /> : null)),
  base("text", "Text", ({ sel }) => (sel.clip?.tipus === "text" ? <PanellText clip={sel.clip} /> : null)),
  base("retol", "Rètol", ({ sel }) => (sel.clip?.tipus === "retol" ? <PanellRetol clip={sel.clip} /> : null)),
  base("transicio", "Transició", ({ sel }) => (sel.transicio ? <PanellTransicio id={sel.transicio} /> : null)),
  base("seleccio", "Selecció", () => <PanellSeleccio />),
  base("projecte", "Projecte", () => <PanellProjecte />),
  base("subtitols", "Subtítols", () => <PanellSubtitols />),
  base("mescla", "Mescla", () => <PanellMescla />),
  base("marcadors", "Marcadors", () => <PanellMarcadors />),
];
