"use client";

/** Diàleg per llançar una operació d'IA amb instruccions (i minuts per a l'argumentari). */

import { useEffect, useState } from "react";
import { AlertTriangle, Sparkles } from "lucide-react";
import { ActionButton, Field, Modal, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { OPERACIO_IA_INFO, type OperacioIA } from "@/lib/municipi-mocions-api";

const PLACEHOLDER: Record<OperacioIA, string> = {
  REDACTAR: "P. ex. To institucional però contundent; tres acords com a màxim; cita les dades de l'informe de la Policia Local.",
  MILLORAR: "P. ex. Escurça l'exposició de motius a la meitat i fes més concret el segon acord.",
  ANALITZAR: "P. ex. Fixa't sobretot en si és competència municipal i en el vot del PSC.",
  ARGUMENTARI: "P. ex. Respon sobretot a l'acusació de populisme; inclou una dada de seguretat del darrer any.",
  COMUNICACIO: "P. ex. To proper per a Instagram; la nota de premsa, per a mitjans comarcals.",
  ESMENES: "P. ex. Preveu sobretot les esmenes del govern.",
};

export function IAModal({
  operacio,
  onClose,
  onLlanca,
  llancant,
  minutsDefecte,
  avisRedaccio,
}: {
  operacio: OperacioIA | null;
  onClose: () => void;
  onLlanca: (d: { operacio: OperacioIA; instruccions?: string; minuts?: number }) => void;
  llancant: boolean;
  minutsDefecte: number;
  /** Hi ha canvis de redacció sense desar */
  avisRedaccio: boolean;
}) {
  const [instruccions, setInstruccions] = useState("");
  const [minuts, setMinuts] = useState(minutsDefecte);
  useEffect(() => {
    if (operacio) {
      setInstruccions("");
      setMinuts(minutsDefecte);
    }
  }, [operacio, minutsDefecte]);
  if (!operacio) return null;
  const info = OPERACIO_IA_INFO[operacio];
  const reescriu = operacio === "REDACTAR" || operacio === "MILLORAR";

  return (
    <Modal open={!!operacio} onClose={() => !llancant && onClose()} title={info.label} subtitle={info.descripcio} width={560}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onLlanca({ operacio, instruccions: instruccions.trim() || undefined, minuts: operacio === "ARGUMENTARI" ? minuts : undefined });
        }}
        className="space-y-12"
      >
        {reescriu && avisRedaccio && (
          <p role="alert" className="flex gap-6 text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-10 py-8">
            <AlertTriangle size={13} className="shrink-0 mt-2" aria-hidden />
            Tens canvis a la redacció sense desar. Desa&apos;ls abans perquè la IA els tingui en compte; si no, quedaran per sobre de la versió nova.
          </p>
        )}
        <Field label={operacio === "MILLORAR" ? "Què vols millorar?" : "Instruccions (opcional)"}>
          <textarea
            value={instruccions}
            onChange={(e) => setInstruccions(e.target.value)}
            rows={4}
            maxLength={4000}
            autoFocus
            className={`${textareaCls} resize-y`}
            placeholder={PLACEHOLDER[operacio]}
          />
        </Field>
        {operacio === "ARGUMENTARI" && (
          <Field label="Durada de la intervenció" hint="Per defecte, la del ROM">
            <select value={minuts} onChange={(e) => setMinuts(Number(e.target.value))} className={`${controlCls} w-auto`}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? "minut" : "minuts"}
                </option>
              ))}
            </select>
          </Field>
        )}
        <p className="text-[11px] text-text-tertiary">
          {reescriu ? "El resultat es desarà com a versió nova: sempre podràs tornar a l'anterior." : "Substituirà el resultat anterior d'aquesta operació."} La IA treballa en segon pla.
        </p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
          <ActionButton variant="secondary" onClick={onClose} disabled={llancant}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={llancant}>
            {!llancant && <Sparkles size={14} aria-hidden />} Comença
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
