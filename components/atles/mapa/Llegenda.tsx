"use client";

/**
 * Llegenda interactiva: mateixos colors i patrons que el mapa, recompte per classe i
 * clic per aïllar-ne una (aria-pressed). Plegable (a mòbil, plegada per defecte).
 */

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, ListFilter, Lock } from "lucide-react";
import { COLORS_VEGUERIA, type ClasseCapa, type DefCapa } from "../comu/capes";
import type { NivellMapa } from "../comu/filtres";
import { MostraClasse } from "../comu/PatronsSvg";

interface Props {
  capa: DefCapa;
  nivell: NivellMapa;
  classes: ClasseCapa[];
  /** Recompte per classe (només a nivell municipi) */
  recompte: number[] | null;
  senseDades: number;
  iso: string | null;
  onIso: (id: string | null) => void;
  vegueries: boolean;
  bloquejada: string | null;
  carregant: boolean;
  /** Hi ha dades de l'API */
  dadesOk: boolean;
}

export function Llegenda({ capa, nivell, classes, recompte, senseDades, iso, onIso, vegueries, bloquejada, carregant, dadesOk }: Props) {
  const [oberta, setOberta] = useState(true);
  useEffect(() => {
    if (window.matchMedia("(max-width: 639px)").matches) setOberta(false);
  }, []);

  const perVegueria = capa.id === "base" && vegueries;
  const llista = perVegueria ? Object.values(COLORS_VEGUERIA) : classes;
  const interactiva = !perVegueria && capa.id !== "base" && nivell === "municipi";
  const titol = perVegueria ? "Vegueries" : nivell !== "municipi" && capa.agregat ? capa.agregat.nom : capa.nom;

  // Color uniforme: no hi ha res a llegir; n'hi ha prou amb una pista d'una línia que no
  // tapi el mapa i que porta a triar una capa
  if (capa.id === "base" && !vegueries && !bloquejada) {
    return (
      <div data-mapa-control className="absolute left-10 bottom-10 z-10 max-w-[calc(100%-64px)]">
        <button
          type="button"
          onClick={() => document.getElementById("atles-capa")?.focus()}
          className="inline-flex items-center gap-6 min-h-[32px] px-10 rounded-pill bg-surface/95 border border-border shadow-card text-[11px] text-text-secondary hover:text-text-primary text-left"
        >
          <ListFilter size={12} aria-hidden="true" className="shrink-0 text-text-tertiary" />
          Color uniforme · <span className="font-semibold text-brand">tria una capa</span>
        </button>
      </div>
    );
  }

  return (
    <div data-mapa-control className="absolute left-10 bottom-10 z-10 max-w-[calc(100%-64px)] sm:max-w-[280px]">
      {!oberta ? (
        <button
          type="button"
          onClick={() => setOberta(true)}
          aria-expanded={false}
          className="inline-flex items-center gap-6 h-36 px-12 rounded-small bg-surface border border-border shadow-card text-[12px] font-semibold text-text-primary"
        >
          <ListFilter size={14} aria-hidden="true" /> Llegenda
          {iso && <span className="w-[6px] h-[6px] rounded-full bg-brand" aria-label="(una classe aïllada)" />}
        </button>
      ) : (
        <section aria-label={`Llegenda: ${titol}`} className="rounded-card bg-surface border border-border shadow-card-md">
          <header className="flex items-center gap-8 pl-12 pr-4 pt-8 pb-4">
            <h3 className="flex-1 text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary truncate">{titol}</h3>
            <button type="button" onClick={() => setOberta(false)} aria-expanded aria-label="Plega la llegenda" className="w-28 h-28 rounded-small flex items-center justify-center text-text-tertiary hover:bg-background">
              <ChevronDown size={14} aria-hidden="true" />
            </button>
          </header>
          {bloquejada ? (
            <p className="px-12 pb-10 text-[12px] text-text-secondary flex items-center gap-6">
              <Lock size={12} aria-hidden="true" /> {bloquejada}
            </p>
          ) : !dadesOk && capa.id !== "base" ? (
            <p className="px-12 pb-10 text-[12px] text-text-secondary max-w-[240px]" role="status">
              {carregant ? "Carregant les dades de la capa…" : "Les dades d'aquesta capa no estan disponibles."}
            </p>
          ) : capa.id === "base" && !vegueries ? (
            <p className="px-12 pb-10 text-[12px] text-text-secondary max-w-[240px]">Color uniforme. Tria una capa per acolorir el mapa amb dades.</p>
          ) : (
            <ul className="px-6 pb-6 max-h-[38dvh] overflow-y-auto">
              {llista.map((c, i) => {
                const n = recompte && !perVegueria ? recompte[i] : null;
                const actiu = iso === c.id;
                const contingut = (
                  <>
                    <MostraClasse classe={c} prefix={`lg-${capa.id}`} />
                    <span className="flex-1 min-w-0 truncate text-left">{c.nom}</span>
                    {n !== null && <span className={`tabular-nums text-[11px] ${carregant ? "text-text-tertiary" : "text-text-secondary"}`}>{n.toLocaleString("ca-ES")}</span>}
                  </>
                );
                return (
                  <li key={c.id}>
                    {interactiva ? (
                      <button
                        type="button"
                        aria-pressed={actiu}
                        onClick={() => onIso(actiu ? null : c.id)}
                        title={actiu ? "Torna a mostrar totes les classes" : "Mostra només aquesta classe"}
                        className={`w-full flex items-center gap-8 px-6 min-h-[28px] rounded-small text-[12px] text-text-primary hover:bg-background ${
                          actiu ? "bg-brand-light ring-1 ring-brand/40" : iso ? "opacity-55" : ""
                        }`}
                      >
                        {contingut}
                      </button>
                    ) : (
                      <div className="flex items-center gap-8 px-6 min-h-[26px] text-[12px] text-text-primary">{contingut}</div>
                    )}
                  </li>
                );
              })}
              {interactiva && senseDades > 0 && (
                <li className="flex items-center gap-8 px-6 min-h-[26px] text-[12px] text-text-secondary">
                  <span className="w-[14px] h-[14px] rounded-[3px] border border-dashed border-text-tertiary bg-[#E8EDF3] shrink-0" aria-hidden="true" />
                  <span className="flex-1">Sense dades</span>
                  <span className="tabular-nums text-[11px]">{senseDades.toLocaleString("ca-ES")}</span>
                </li>
              )}
            </ul>
          )}
          {!bloquejada && (capa.nota || iso) && (
            <div className="px-12 pb-8 pt-2 border-t border-border flex flex-col gap-4">
              {capa.nota && <p className="text-[11px] text-text-secondary">{capa.nota}</p>}
              {iso && (
                <button type="button" onClick={() => onIso(null)} className="self-start text-[11px] font-semibold text-brand hover:underline inline-flex items-center gap-4 min-h-[24px]">
                  <ChevronUp size={12} aria-hidden="true" className="rotate-90" /> Mostra totes les classes
                </button>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
