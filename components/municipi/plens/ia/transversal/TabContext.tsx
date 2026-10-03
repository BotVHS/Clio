"use client";

/**
 * Pestanya «Context»: les llistes de text (de la v1 o opcionals a la v2),
 * plegades. Útils com a lectura, però el tauler es basa en les dades.
 */

import { useState } from "react";
import type { AnalisiMultiNorm, MultiResponse } from "@/lib/municipi-plens-ia";
import { GrupRef, Seccio } from "../comu";
import { Buit } from "./grafics";
import { ItemContextCard } from "./targetes";

export const TITOL_CONTEXT: Record<string, string> = {
  evolucioPosicionament: "Evolució del posicionament",
  sintoniaGovernOposicio: "Sintonia govern-oposició",
  evolucioDiscurs: "Evolució del discurs",
  regidorsActius: "Regidors més actius",
  temesRecurrents: "Temes recurrents",
  evolucioConfrontacio: "Evolució de la confrontació",
  canvisPrioritats: "Canvis de prioritats",
  canvisDiscurs: "Canvis de discurs",
  aliances: "Aliances (text)",
  canvisVot: "Canvis de vot (text)",
  propostesRecuperades: "Propostes recuperades (text)",
  seguimentCompromisos: "Seguiment dels compromisos (text)",
};

export function llistesContext(a: AnalisiMultiNorm) {
  return [
    ...(Object.keys(TITOL_CONTEXT) as string[])
      .filter((k) => Array.isArray((a as unknown as Record<string, unknown>)[k]) && !["aliances", "canvisVot", "propostesRecuperades"].includes(k))
      .map((k) => ({ clau: k, items: ((a as unknown as Record<string, unknown>)[k] as AnalisiMultiNorm["temesRecurrents"]) ?? [] })),
    ...a.v1Llistes,
  ].filter((l) => l.items.length > 0);
}

export function TabContext({ d }: { d: MultiResponse }) {
  const a = d.vigent!;
  const llistes = llistesContext(a);
  const [obertes, setObertes] = useState<Set<string>>(new Set());
  const commuta = (id: string) =>
    setObertes((s) => {
      const n = new Set(Array.from(s));
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (!llistes.length && !a.temesPrioritaris.length) return <Buit text="Aquesta versió no té llistes de context." />;
  return (
    <div className="space-y-10">
      {a.temesPrioritaris.length > 0 && (
        <Seccio id="tvc-temes" titol="Temes prioritaris per grup" n={a.temesPrioritaris.length} obert={obertes.has("tvc-temes")} onToggle={() => commuta("tvc-temes")}>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {a.temesPrioritaris.map((t) => (
              <li key={t.grupId} className="rounded-small border border-border p-10">
                <GrupRef id={t.grupId} />
                <ol className="mt-6 space-y-3 list-decimal pl-18 text-[12px] text-text-primary">
                  {t.temes.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        </Seccio>
      )}
      {llistes.map((l) => (
        <Seccio key={l.clau} id={`tvc-${l.clau}`} titol={TITOL_CONTEXT[l.clau] ?? l.clau} n={l.items.length} obert={obertes.has(`tvc-${l.clau}`)} onToggle={() => commuta(`tvc-${l.clau}`)}>
          <ul className="space-y-8">
            {l.items.map((it, i) => (
              <ItemContextCard key={i} it={it} />
            ))}
          </ul>
        </Seccio>
      ))}
    </div>
  );
}
