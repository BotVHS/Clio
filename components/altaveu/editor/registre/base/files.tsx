"use client";

/**
 * Exemple de FILA ESPECIAL de la línia de temps (contracte v3): marcadors de
 * rang (F6: `Marcador.durada`). Només es mostra si n'hi ha algun. P6 la pot
 * ampliar (llista de marcadors, notes) al seu paquet.
 */

import type { FilaTimeline } from "../tipus";

export const FILES_BASE: FilaTimeline[] = [
  {
    id: "marcadors-rang",
    nom: "Marcadors",
    alcada: 14,
    posicio: "dalt",
    ordre: 10,
    visible: (c) => c.e.marcadors.some((m) => (m.durada ?? 0) > 0),
    Component: ({ c, pps }) => (
      <>
        {c.e.marcadors
          .filter((m) => (m.durada ?? 0) > 0)
          .map((m) => (
            <span key={m.id} title={m.nota ? `${m.nom}: ${m.nota}` : m.nom} className="absolute top-2 h-10 rounded-[2px] opacity-70" style={{ left: m.t * pps, width: Math.max(2, (m.durada ?? 0) * pps), background: m.color }} />
          ))}
      </>
    ),
  },
];
