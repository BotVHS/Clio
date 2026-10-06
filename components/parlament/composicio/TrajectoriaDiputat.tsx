"use client";

/**
 * Trajectòria d'un diputat/da a la fitxa lateral: cronologia d'altes i baixes
 * als grups i òrgans (amb el motiu: nomenament, substitució, dissolució de
 * l'òrgan…) i el càrrec, a partir de l'historial de pertinences de l'API del
 * Parlament i del cercador d'adscripcions; i el personal de suport (lletrats,
 * gestors) adscrit als òrgans on té càrrec.
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { HistorialPersonaDTO } from "@/lib/parlament-siap-api";
import { useParlament } from "../ParlamentContext";
import { SectionLabel } from "../ui";
import { formatData } from "./tipus";

const MOSTRA = 8;

export function TrajectoriaDiputat({ codi }: { codi: string }) {
  const { apiBase } = useParlament();
  const [totes, setTotes] = useState(false);
  const [veurePersonal, setVeurePersonal] = useState(false);
  const q = useQuery({
    queryKey: ["parlament-diputat-historial", apiBase, codi],
    enabled: /^\d+$/.test(codi),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<HistorialPersonaDTO> => {
      const r = await fetch(`${apiBase}/composicio/diputats/${encodeURIComponent(codi)}/historial`, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
  });
  const h = q.data;
  if (!h || (h.cronologia.length === 0 && h.personal.length === 0)) return null;
  const events = totes ? h.cronologia : h.cronologia.slice(0, MOSTRA);
  const legs = h.persona?.legislaturesDiputat ?? [];

  return (
    <>
      <section className="space-y-8" aria-label="Trajectòria">
        <SectionLabel right={legs.length > 0 ? <span className="text-[11px] text-text-tertiary tabular-nums">Diputat/da a {legs.length} legislatura{legs.length === 1 ? "" : "s"}</span> : undefined}>
          Trajectòria
        </SectionLabel>
        <ol className="relative space-y-10 pl-16 before:absolute before:left-[4px] before:top-[6px] before:bottom-[6px] before:w-px before:bg-border">
          {events.map((e, i) => (
            <li key={`${e.tipus}-${e.entitatCodi}-${e.data}-${i}`} className="relative">
              <span
                className={`absolute -left-[16px] top-[5px] w-[9px] h-[9px] rounded-full border-2 border-surface ${e.tipus === "ALTA" ? "bg-emerald-500" : "bg-slate-400"}`}
                aria-hidden
              />
              <p className="text-[12px] text-text-primary leading-snug">
                <span className="font-medium">{e.tipus === "ALTA" ? "Alta" : "Baixa"}</span>
                {e.carrec && !/^(membre|diputat|diputada)$/i.test(e.carrec) ? <span> com a {e.carrec.toLowerCase()}</span> : null}
                <span className="text-text-secondary"> · {e.entitat}</span>
              </p>
              <p className="text-[11px] text-text-tertiary tabular-nums">
                {formatData(e.data) ?? "Sense data"}
                {e.motiu && <span> — {e.motiu}</span>}
                {e.legislatura ? <span> · leg. {e.legislatura}</span> : null}
              </p>
            </li>
          ))}
        </ol>
        {h.cronologia.length > MOSTRA && (
          <button type="button" onClick={() => setTotes((v) => !v)} aria-expanded={totes} className="text-[12px] font-medium text-brand hover:underline underline-offset-2 rounded-[4px]">
            {totes ? "Mostra'n menys" : `Veure tota la trajectòria (${h.cronologia.length})`}
          </button>
        )}
        {!h.ambMotius && <p className="text-[11px] text-text-tertiary">Els motius d&apos;alta i baixa apareixen quan s&apos;ha sincronitzat la font «Adscripcions».</p>}
      </section>

      {h.personal.length > 0 && (
        <section className="space-y-8" aria-label="Personal de suport">
          <SectionLabel right={<span className="text-[11px] text-text-tertiary tabular-nums">{h.personal.length} òrgans</span>}>Personal de suport</SectionLabel>
          <button type="button" onClick={() => setVeurePersonal((v) => !v)} aria-expanded={veurePersonal} className="text-[12px] font-medium text-brand hover:underline underline-offset-2 rounded-[4px]">
            {veurePersonal ? "Amaga el personal" : "Veure lletrats i gestors dels seus òrgans"}
          </button>
          {veurePersonal && (
            <ul className="space-y-8">
              {h.personal.map((g) => (
                <li key={g.entitatCodi ?? g.entitat} className="text-[12px]">
                  <p className="font-medium text-text-primary">{g.entitat}</p>
                  <p className="text-text-secondary">{g.persones.map((p) => `${p.nom.trim()}${p.carrec ? ` (${p.carrec.toLowerCase()})` : ""}`).join(" · ")}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
