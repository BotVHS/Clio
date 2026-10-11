"use client";

/** G1 · Diàleg ràpid «Comenta al capçal» (ordre p7.comenta, tecla C). */

import { useState } from "react";
import { SEQUENCIA_PRINCIPAL } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { formatTC } from "../format";
import { useComentarisMutacions } from "./api";
import { CampComentari } from "./CampComentari";
import { posaEstatColab, useEstatColab } from "./estat";

export function DialegComenta({ onTanca }: { onTanca: () => void; props?: Record<string, unknown> }) {
  const c = useEditor();
  const mut = useComentarisMutacions(c.projecte.id);
  const { rangInici } = useEstatColab();
  const [t] = useState(() => c.rep.t);
  const de = rangInici != null ? Math.min(rangInici, t) : t;
  const fins = rangInici != null ? Math.max(rangInici, t) : null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Comenta" className="fixed inset-0 z-[95] flex items-start justify-center pt-[18vh] bg-black/40" onClick={onTanca}>
      <div className="w-[420px] max-w-[92vw] rounded-[6px] bg-studio-2 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)] p-12 space-y-8" onClick={(e) => e.stopPropagation()}>
        <p className="text-[12px] font-semibold text-studio-text">
          Comentari a <span className="font-mono tabular-nums">{fins != null ? `${formatTC(de)}–${formatTC(fins)}` : formatTC(de)}</span>
        </p>
        <CampComentari
          projecteId={c.projecte.id}
          enabled={c.dades.mode === "api"}
          autoFocus
          placeholder="Escriu un comentari (@ per mencionar)"
          enviant={mut.crea.isPending}
          onCancela={onTanca}
          onEnvia={async (text, mencions) => {
            try {
              await mut.crea.mutateAsync({ t: de, tFi: fins, text, mencions, sequenciaId: c.sequenciaActiva === SEQUENCIA_PRINCIPAL ? null : c.sequenciaActiva });
              posaEstatColab({ rangInici: null });
              c.avisa("Comentari afegit");
              onTanca();
              return true;
            } catch (e) {
              c.avisa(e instanceof Error ? e.message : "No s'ha pogut desar el comentari", "error");
              return false;
            }
          }}
        />
      </div>
    </div>
  );
}
