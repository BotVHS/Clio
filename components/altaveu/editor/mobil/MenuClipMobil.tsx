"use client";

/**
 * Menú contextual d'un clip al mòbil (pressió llarga a la línia de temps):
 * accions grans (≥ 44 px) en una graella dins del full inferior, sense tapar
 * el visor. Les accions que obren un panell (velocitat, volum, efectes,
 * propietats) les resol l'EditorMobil amb `onObre`.
 */

import { ArrowDown, ArrowUp, CheckSquare, Copy, Gauge, Link2, Scissors, SlidersHorizontal, Sparkles, Trash2, Unlink, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { actualitzaClip } from "@/lib/altaveu/accions-edicio";
import { trobaClip } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { useOperacions } from "../operacions";
import { desenllacaSeleccionats, enllacaSeleccionats } from "../muntatge/accions";
import { FOCUS } from "../ui";

export type PanellMenu = "clip" | "volum" | "efectes-clip";

interface Accio {
  id: string;
  nom: string;
  icona: LucideIcon;
  fes: () => void;
  perill?: boolean;
  desactivada?: boolean;
}

export function MenuClipMobil({ clipId, onTanca, onObre, onMulti }: { clipId: string; onTanca: () => void; onObre: (p: PanellMenu) => void; onMulti: () => void }) {
  const c = useEditor();
  const { e, ed, seleccio, editable } = c;
  const ops = useOperacions();
  const f = trobaClip(e, clipId);
  if (!f) return <p className="p-12 text-[13px] text-studio-text-2">Aquest clip ja no existeix.</p>;
  const clip = f.clip;
  const ids = seleccio.includes(clipId) ? seleccio : [clipId];
  const ambSo = clip.tipus === "video" || clip.tipus === "audio";
  const mut = ambSo && clip.audio.silenciat;
  const enllacat = ids.some((id) => !!trobaClip(e, id)?.clip.grupId);
  const fes = (fn: () => void) => () => {
    fn();
    onTanca();
  };
  const accions: Accio[] = [
    { id: "divideix", nom: "Divideix", icona: Scissors, fes: fes(() => ops.divideix()), desactivada: !editable },
    { id: "duplica", nom: "Duplica", icona: Copy, fes: fes(() => ops.duplica(ids)), desactivada: !editable },
    ...(ambSo
      ? [
          { id: "velocitat", nom: "Velocitat", icona: Gauge, fes: () => onObre("clip") },
          { id: "volum", nom: "Volum", icona: Volume2, fes: () => onObre("volum") },
          {
            id: "silencia",
            nom: mut ? "Activa el so" : "Silencia",
            icona: mut ? Volume2 : VolumeX,
            desactivada: !editable,
            fes: fes(() =>
              ed.canvia(mut ? "Activa el so del clip" : "Silencia el clip", (x) =>
                actualitzaClip(x, clipId, (cc) => {
                  if (cc.tipus === "video" || cc.tipus === "audio") cc.audio.silenciat = !mut;
                }),
              ),
            ),
          },
        ]
      : []),
    ...("efectes" in clip ? [{ id: "efectes", nom: "Efectes", icona: Sparkles, fes: () => onObre("efectes-clip") }] : []),
    enllacat
      ? { id: "desenllaca", nom: "Desenllaça", icona: Unlink, fes: fes(() => desenllacaSeleccionats({ ...c, seleccio: ids })), desactivada: !editable }
      : { id: "enllaca", nom: "Enllaça", icona: Link2, fes: fes(() => enllacaSeleccionats({ ...c, seleccio: ids })), desactivada: !editable || ids.length < 2 },
    { id: "amunt", nom: "Pista de sobre", icona: ArrowUp, fes: fes(() => ops.mouDePista(1)), desactivada: !editable },
    { id: "avall", nom: "Pista de sota", icona: ArrowDown, fes: fes(() => ops.mouDePista(-1)), desactivada: !editable },
    { id: "propietats", nom: "Propietats", icona: SlidersHorizontal, fes: () => onObre("clip") },
    { id: "multi", nom: "Selecciona'n més", icona: CheckSquare, fes: fes(onMulti) },
    { id: "elimina", nom: ids.length > 1 ? `Elimina (${ids.length})` : "Elimina", icona: Trash2, fes: fes(() => ops.elimina(ids)), perill: true, desactivada: !editable },
  ];
  return (
    <div role="menu" aria-label="Opcions del clip" className="grid grid-cols-4 gap-4 p-8">
      {accions.map((a) => {
        const I = a.icona;
        return (
          <button
            key={a.id}
            type="button"
            role="menuitem"
            data-accio={a.id}
            disabled={a.desactivada}
            onClick={a.fes}
            className={`min-h-[64px] px-4 py-8 rounded-[6px] bg-studio-2 flex flex-col items-center justify-center gap-6 text-center text-[11px] leading-tight disabled:opacity-35 ${
              a.perill ? "text-danger" : "text-studio-text"
            } active:bg-studio-4 ${FOCUS}`}
          >
            <I size={20} strokeWidth={1.75} aria-hidden />
            {a.nom}
          </button>
        );
      })}
    </div>
  );
}
