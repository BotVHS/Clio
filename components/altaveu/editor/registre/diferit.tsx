"use client";

/**
 * Rendiment (docs/altaveu/rendiment.md): components del registre carregats a
 * demanda (code-splitting amb `next/dynamic`). Les pestanyes, panells i diàlegs
 * poc usats no entren al tros inicial de l'editor: es baixen la primera vegada
 * que s'obren. Mentre es carreguen es reserva l'espai (sense salts de disseny).
 *
 * Si el tros no es pot baixar (xarxa, desplegament nou) o el component peta en
 * pintar-se, només falla aquell panell: l'editor continua obert i el projecte
 * no es perd.
 */

import { Component, type ComponentType, type ReactNode } from "react";
import dynamic from "next/dynamic";

function AvisPanell({ alcada }: { alcada?: number }) {
  return (
    <div role="alert" className="flex w-full items-center gap-8 p-10 text-[12px] text-studio-text-2" style={{ minHeight: alcada }}>
      <span className="flex-1">No s&apos;ha pogut carregar aquest panell.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="h-24 rounded-[3px] px-8 text-accent hover:bg-studio-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent"
      >
        Recarrega
      </button>
    </div>
  );
}

class LimitPanell extends Component<{ alcada?: number; children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  componentDidCatch(err: unknown) {
    console.error("[altaveu] Panell diferit", err);
  }
  render() {
    return this.state.error ? <AvisPanell alcada={this.props.alcada} /> : this.props.children;
  }
}

// Els components del registre reben les props del seu punt d'extensió (alguns no en fan servir cap)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function diferit<P extends object>(carrega: () => Promise<ComponentType<P>>, op: { alcada?: number } = {}): ComponentType<any> {
  const Carregat = dynamic(
    () =>
      carrega().catch((err) => {
        console.error("[altaveu] No s'ha pogut baixar un panell", err);
        const Avis = () => <AvisPanell alcada={op.alcada} />;
        return Avis as unknown as ComponentType<P>;
      }),
    {
      ssr: false,
      loading: () =>
        op.alcada ? (
          <div aria-busy="true" aria-label="Carregant" className="w-full p-10" style={{ minHeight: op.alcada }}>
            <span className="block h-12 w-2/3 rounded-[2px] bg-studio-2 motion-safe:animate-pulse" />
          </div>
        ) : null,
    },
  );
  function Diferit(props: P) {
    return (
      <LimitPanell alcada={op.alcada}>
        <Carregat {...props} />
      </LimitPanell>
    );
  }
  return Diferit;
}
