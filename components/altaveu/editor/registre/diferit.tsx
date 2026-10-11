"use client";

/**
 * Rendiment (docs/altaveu/rendiment.md): components del registre carregats a
 * demanda (code-splitting amb `next/dynamic`). Les pestanyes, panells i diàlegs
 * poc usats no entren al tros inicial de l'editor: es baixen la primera vegada
 * que s'obren. Mentre es carreguen es reserva l'espai (sense salts de disseny).
 */

import dynamic from "next/dynamic";
import type { ComponentType } from "react";

// Els components del registre reben les props del seu punt d'extensió (alguns no en fan servir cap)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function diferit<P extends object>(carrega: () => Promise<ComponentType<P>>, op: { alcada?: number } = {}): ComponentType<any> {
  return dynamic(carrega, {
    ssr: false,
    loading: () =>
      op.alcada ? (
        <div aria-busy="true" aria-label="Carregant" className="w-full p-10" style={{ minHeight: op.alcada }}>
          <span className="block h-12 w-2/3 rounded-[2px] bg-studio-2 motion-safe:animate-pulse" />
        </div>
      ) : null,
  });
}
