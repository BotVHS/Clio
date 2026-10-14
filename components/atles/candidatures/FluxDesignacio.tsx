"use client";

/**
 * Flux de designació d'una candidatura municipal (per defecte, Estatuts art. 92 i 103 i
 * LOREG): proposta de la junta local → aprovació del Comitè de Govern → termini
 * d'impugnació (3 dies, Comissió de Garanties) → presentació a la Junta Electoral de Zona
 * → proclamació. Els estats i les transicions surten del catàleg editable.
 */

import { useState } from "react";
import { Check, ChevronRight, Clock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { AtlesCandidaturaDetall, AtlesEstatCandidatura } from "@/lib/atles-contracte";
import { Confirmacio } from "@/components/atles/fitxa/base/ui";
import { data, dies } from "@/components/atles/fitxa/base/format";

const FASES_PRINCIPALS = new Set(["PREPARACIO", "APROVACIO", "PRESENTADA", "FINAL"]);

export function FluxDesignacio({
  candidatura,
  estats,
  potEditar,
  onTransicio,
}: {
  candidatura: AtlesCandidaturaDetall;
  estats: AtlesEstatCandidatura[];
  potEditar: boolean;
  onTransicio: (clau: string, motiu: string) => Promise<void>;
}) {
  const [desti, setDesti] = useState<{ clau: string; nom: string } | null>(null);
  const actual = candidatura.estat;
  // Camí principal: fases de tramitació, sense desviacions (impugnada, retirada…) excepte l'actual
  const cami = estats
    .filter((e) => e.actiu && (FASES_PRINCIPALS.has(e.fase) || e.clau === actual.clau) && (e.clau !== "IMPUGNADA" || actual.clau === "IMPUGNADA"))
    .sort((a, b) => a.ordre - b.ordre);
  const iActual = cami.findIndex((e) => e.clau === actual.clau);
  const termini = candidatura.terminiEstat;
  const diesTermini = termini ? Math.ceil((new Date(termini).getTime() - Date.now()) / 86400000) : null;

  return (
    <div>
      <ol className="flex flex-col sm:flex-row sm:flex-wrap gap-6 sm:gap-0 sm:items-center" aria-label="Flux de designació">
        {cami.map((e, i) => {
          const fet = iActual >= 0 && i < iActual;
          const ara = i === iActual;
          const desviacio = e.clau === "IMPUGNADA" || e.fase === "DESCARTADA";
          return (
            <li key={e.clau} className="flex items-center" aria-current={ara ? "step" : undefined}>
              <span
                className={`inline-flex items-center gap-6 rounded-pill border px-10 py-4 text-[12px] whitespace-nowrap ${
                  ara
                    ? desviacio
                      ? "border-amber-300 bg-amber-50 text-amber-900 font-semibold"
                      : "border-brand bg-brand text-white font-semibold"
                    : fet
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-border bg-surface text-text-secondary"
                }`}
              >
                {fet ? <Check size={12} aria-hidden="true" /> : <span className="tabular-nums text-[11px] opacity-80">{i + 1}</span>}
                {e.nom}
                <span className="sr-only">{ara ? " (estat actual)" : fet ? " (fet)" : " (pendent)"}</span>
              </span>
              {i < cami.length - 1 && <ChevronRight size={14} className="hidden sm:block mx-2 text-text-tertiary" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>
      {iActual < 0 && (
        <p className="mt-8 text-[12px] text-text-secondary">
          Estat actual: <strong className="text-text-primary">{actual.nom}</strong> (fora del camí principal de tramitació).
        </p>
      )}
      {termini && (
        <p className={`mt-10 inline-flex items-center gap-6 rounded-small px-10 py-6 text-[12px] ${diesTermini !== null && diesTermini <= 1 ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800"}`}>
          <Clock size={13} aria-hidden="true" />
          Termini de l&apos;estat «{actual.nom}»: fins al {data(termini)} ({dies(diesTermini)})
        </p>
      )}
      {potEditar && candidatura.transicions.length > 0 && (
        <div className="mt-12 flex flex-wrap items-center gap-8">
          <span className="text-[12px] text-text-secondary">Passa a:</span>
          {candidatura.transicions.map((t) => {
            const enrere = t.ordre < actual.ordre;
            return (
              <Button key={t.clau} size="sm" variant={enrere || t.fase === "DESCARTADA" ? "secondary" : "primary"} onClick={() => setDesti({ clau: t.clau, nom: t.nom })} className="min-h-[32px]">
                {t.nom}
              </Button>
            );
          })}
        </div>
      )}
      <Confirmacio
        obert={!!desti}
        onTanca={() => setDesti(null)}
        titol={`Passa a «${desti?.nom ?? ""}»`}
        text="El canvi d'estat queda a l'historial de la candidatura amb el teu nom i el motiu."
        textBoto="Canvia l'estat"
        demanaMotiu
        etiquetaMotiu="Motiu o referència (acta, acord…)"
        onConfirma={(motiu) => onTransicio(desti!.clau, motiu)}
      />
    </div>
  );
}
