/**
 * Ordres, accions de menú i capes de visor del paquet P2 (color i imatge).
 *   p2.copia-atributs (mod+alt+c) · p2.enganxa-atributs (mod+alt+v) ·
 *   p2.iguala (iguala amb el clip anterior de la pista) · p2.scopes ·
 *   p2.capa-ajust (capa d'ajust a l'interval de la selecció o al capçal).
 */

import { aplicaIgualaColor, copiaAtributs, creaCapaAjust, enganxaAtributs } from "@/lib/altaveu/accions";
import { paramsIguala } from "@/lib/altaveu/color/iguala";
import { trobaClip, type Clip } from "@/lib/altaveu/edicio";
import { duradaClip, fiClip } from "@/lib/altaveu/temps";
import type { EditorCtxValue } from "../EditorContext";
import type { AccioMenuClip, OrdreReg } from "../registre/tipus";
import { canviaEstatColor, estatColor } from "./estat";
import { estadistiquesClip } from "./fotogrames";
import { teColor } from "./PanellColor";

const seleccionat = (c: EditorCtxValue): Clip | null => {
  const id = c.seleccio[0];
  return id ? trobaClip(c.e, id)?.clip ?? null : null;
};

export function copiaAtributsSel(c: EditorCtxValue): void {
  const clip = seleccionat(c);
  const a = clip ? copiaAtributs(c.e, clip.id) : null;
  if (!a || !clip) return c.avisa("Selecciona un clip de vídeo o d'imatge");
  canviaEstatColor({ atributs: a, atributsDe: clip.nom ?? clip.id });
  c.avisa("Atributs de color copiats");
}

export function enganxaAtributsSel(c: EditorCtxValue): void {
  const a = estatColor().atributs;
  if (!a) return c.avisa("No hi ha atributs copiats");
  c.ed.canvia("Enganxa els atributs", (x) => enganxaAtributs(x, c.seleccio, a));
}

/** Capa d'ajust: a l'interval dels clips seleccionats o 5 s des del capçal */
export function capaAjust(c: EditorCtxValue): void {
  const clips = c.seleccio.map((id) => trobaClip(c.e, id)?.clip).filter((x): x is Clip => !!x);
  const a = clips.length ? Math.min(...clips.map((x) => x.inici)) : c.rep.t;
  const b = clips.length ? Math.max(...clips.map((x) => fiClip(x))) : c.rep.t + 5;
  let id: string | null = null;
  c.ed.canvia("Capa d'ajust", (x) => {
    const r = creaCapaAjust(x, a, Math.max(0.5, b - a));
    id = r.id;
    return r.e;
  });
  if (id) c.selecciona([id]);
  else c.avisa("No s'hi pot afegir una pista més", "error");
}

async function igualaAmbAnterior(c: EditorCtxValue): Promise<void> {
  const f = c.seleccio[0] ? trobaClip(c.e, c.seleccio[0]) : null;
  if (!f) return c.avisa("Selecciona el clip que vols igualar");
  const clips = (f.pista.clips as Clip[]).filter((x) => x.id !== f.clip.id && x.inici < f.clip.inici && (x.tipus === "video" || x.tipus === "imatge" || x.tipus === "fotograma"));
  const ref = clips.sort((a, b) => b.inici - a.inici)[0];
  if (!ref) return c.avisa("No hi ha cap clip anterior a la pista per igualar-hi el color");
  const [sf, sr] = await Promise.all([estadistiquesClip(f.clip, c.recursos), estadistiquesClip(ref, c.recursos)]);
  if (!sf || !sr) return c.avisa("No s'ha pogut llegir cap fotograma d'un dels clips", "error");
  c.ed.canvia("Iguala el color", (x) => aplicaIgualaColor(x, f.clip.id, paramsIguala(sf, sr)));
}

export const ORDRES_P2: OrdreReg[] = [
  { id: "p2.copia-atributs", nom: "Copia els atributs de color", grup: "Color", drecera: "mod+alt+c", disponible: ({ c }) => teColor(seleccionat(c)), executa: ({ c }) => copiaAtributsSel(c) },
  { id: "p2.enganxa-atributs", nom: "Enganxa els atributs de color", grup: "Color", drecera: "mod+alt+v", edita: true, disponible: ({ c }) => c.seleccio.length > 0 && !!estatColor().atributs, executa: ({ c }) => enganxaAtributsSel(c) },
  { id: "p2.iguala", nom: "Iguala el color amb el clip anterior", grup: "Color", edita: true, disponible: ({ c }) => teColor(seleccionat(c)), executa: ({ c }) => void igualaAmbAnterior(c) },
  { id: "p2.scopes", nom: "Mostra o amaga els scopes", grup: "Visualització", executa: () => canviaEstatColor({ scopes: !estatColor().scopes }) },
  { id: "p2.capa-ajust", nom: "Afegeix una capa d'ajust", grup: "Color", edita: true, executa: ({ c }) => capaAjust(c) },
];

export const MENU_P2: AccioMenuClip[] = [
  {
    id: "p2.capa-ajust",
    nom: "Capa d'ajust a sobre",
    ordre: 60,
    disponible: (clip) => clip.tipus !== "audio" && duradaClip(clip) > 0,
    executa: (clip, c) => {
      c.selecciona([clip.id]);
      let id: string | null = null;
      c.ed.canvia("Capa d'ajust", (x) => {
        const r = creaCapaAjust(x, clip.inici, duradaClip(clip));
        id = r.id;
        return r.e;
      });
      if (id) c.selecciona([id]);
    },
  },
  { id: "p2.copia-atributs", nom: "Copia els atributs de color", ordre: 61, drecera: "Ctrl+Alt+C", disponible: (clip) => teColor(clip), executa: (clip, c) => copiaAtributsSel({ ...c, seleccio: [clip.id] }) },
  { id: "p2.enganxa-atributs", nom: "Enganxa els atributs de color", ordre: 62, drecera: "Ctrl+Alt+V", disponible: (clip) => teColor(clip) && !!estatColor().atributs, executa: (clip, c) => enganxaAtributsSel({ ...c, seleccio: c.seleccio.includes(clip.id) ? c.seleccio : [clip.id] }) },
];
