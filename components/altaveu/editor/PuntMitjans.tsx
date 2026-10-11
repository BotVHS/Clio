"use client";

/**
 * Punt de muntatge del panell «Mitjans» (paquet D: components/altaveu/mitjans/
 * PanellMitjans.tsx). S'importa de manera dinàmica i tolerant: si no hi és (o
 * en mode de prova, sense API), es mostra la llista de mitjans del projecte,
 * que també es poden arrossegar a la línia de temps.
 */

import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";
import { AudioLines, Film, Image as ImageIcon, Plus } from "lucide-react";
import type { RecursDetall } from "@/lib/altaveu/api";
import { useEditor } from "./EditorContext";
import { formatDurada } from "./format";
import { MIME_RECURS, useOperacions } from "./operacions";
import { FOCUS } from "./ui";

interface OnAfegeix {
  lloc: "capcal" | "final";
  entrada?: number;
  sortida?: number;
  rol?: "veu" | "musica" | "efectes";
}

type PropsPanell = {
  projecte: { id: string; espaiSlug: string | null; recursIds?: string[] };
  onAfegeix: (recurs: RecursDetall, on: OnAfegeix) => void;
  className?: string;
};

const PanellMitjansD = dynamic<PropsPanell>(
  () =>
    import("../mitjans/PanellMitjans")
      .then((m) => m.PanellMitjans as unknown as React.ComponentType<PropsPanell>)
      .catch(() => MitjansDelProjecte as unknown as React.ComponentType<PropsPanell>),
  { ssr: false, loading: () => <p className="px-10 py-12 text-[12px] text-studio-text-3">Carregant…</p> },
);

/** Si el panell de D falla en temps d'execució, no tomba l'editor */
class Tallafocs extends Component<{ children: ReactNode; reserva: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? this.props.reserva : this.props.children;
  }
}

const ICONES = { VIDEO: Film, AUDIO: AudioLines, IMATGE: ImageIcon } as const;

/** Llista mínima dels mitjans del projecte (reserva i mode de prova) */
export function MitjansDelProjecte({ superposicio = false }: { superposicio?: boolean }) {
  const { recursos, rep } = useEditor();
  const ops = useOperacions();
  const llista = Array.from(recursos.values());
  if (!llista.length) return <p className="px-10 py-12 text-[12px] text-studio-text-3">El projecte encara no té mitjans.</p>;
  return (
    <ul className="py-4">
      {llista.map((r) => {
        const Icona = ICONES[r.tipus];
        const drag = { recursId: r.id, tipus: r.tipus, durada: r.durada, nom: r.nom };
        return (
          <li key={r.id}>
            <div
              draggable
              onDragStart={(ev) => {
                ev.dataTransfer.setData(MIME_RECURS, JSON.stringify(drag));
                ev.dataTransfer.effectAllowed = "copy";
              }}
              className="group h-[44px] px-10 flex items-center gap-8 hover:bg-studio-4 cursor-grab"
            >
              <span className="w-[56px] h-32 rounded-[2px] bg-studio-0 flex items-center justify-center shrink-0">
                <Icona size={14} className="text-studio-mute" aria-hidden />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-[12px] text-studio-text truncate">{r.nom}</span>
                <span className="block font-mono text-[10px] text-studio-text-3">
                  {r.durada != null ? formatDurada(r.durada) : r.tipus === "IMATGE" ? "imatge" : ""}
                  {r.estat !== "LLEST" ? ` · ${r.estat === "ERROR" ? "error" : "preparant"}` : ""}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Afegeix ${r.nom} al capçal`}
                title="Afegeix al capçal"
                onClick={() => ops.insereixRecurs(drag, { pistaId: null, t: rep.t }, r.tipus === "AUDIO" ? "musica" : "veu", superposicio)}
                className={`w-24 h-24 rounded-[4px] flex items-center justify-center text-studio-text-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-studio-3 ${FOCUS}`}
              >
                <Plus size={14} aria-hidden />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function PuntMitjans({ superposicio = false }: { superposicio?: boolean }) {
  const { dades, projecte, e, rep, afegeixRecurs } = useEditor();
  const ops = useOperacions();
  if (dades.mode === "mock") return <MitjansDelProjecte superposicio={superposicio} />;
  const recursIds = Array.from(new Set(e.pistes.flatMap((p) => p.clips.map((c) => ("recursId" in c ? c.recursId : null)).filter((x): x is string => !!x))));
  return (
    <Tallafocs reserva={<MitjansDelProjecte superposicio={superposicio} />}>
      <PanellMitjansD
        className="h-full"
        projecte={{ id: projecte.id, espaiSlug: projecte.ambit?.slug ?? null, recursIds }}
        onAfegeix={(r, on) => {
          afegeixRecurs(r);
          ops.insereixRecurs({ recursId: r.id, tipus: r.tipus, entrada: on.entrada, sortida: on.sortida, durada: r.durada, nom: r.nom }, on.lloc === "final" ? null : { pistaId: null, t: rep.t }, on.rol ?? (r.tipus === "AUDIO" ? "musica" : "veu"), superposicio);
        }}
      />
    </Tallafocs>
  );
}
