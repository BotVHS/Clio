"use client";

/**
 * «Canvia de grup / passa a no adscrit»: el regidor conserva l'acta però canvia
 * de grup (o el deixa) a partir d'una data. L'historial anterior es conserva i
 * les estadístiques dels plens anteriors continuen comptant-lo al grup d'abans.
 */

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, Field, Modal, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { GRUP_NO_ADSCRIT, type Regidor } from "@/lib/municipi-grups";
import { useGrupsMutacions, type GrupsIndex } from "../useGrups";
import { ambArticle, avuiDia, clauGrupEnDia, diaAnterior, diaDe, elDia, esDiaValid, formatDia, infoClau, type ClauGrup } from "./model";
import { AvisError, ClauChip, GrupSelect, msgError, textONull } from "./ui";

export function CanviGrupDialog({
  open,
  onClose,
  regidor,
  index,
  onHistorial,
}: {
  open: boolean;
  onClose: () => void;
  regidor: Regidor | null;
  index: GrupsIndex;
  /** Obre l'historial (per corregir trams antics) */
  onHistorial?: (r: Regidor) => void;
}) {
  const { success: toastOk } = useToast();
  const { canviGrup } = useGrupsMutacions();
  const [data, setData] = useState("");
  const [desti, setDesti] = useState<ClauGrup>(GRUP_NO_ADSCRIT);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const regidorRef = useRef(regidor);
  regidorRef.current = regidor;
  const grupsRef = useRef(index.grups);
  grupsRef.current = index.grups;
  useEffect(() => {
    if (!open) return;
    setData(avuiDia());
    // Proposta: si ara és en un grup, passar a no adscrit; si no, el primer grup actiu
    const r = regidorRef.current;
    setDesti(r?.grupId && !r.noAdscrit ? GRUP_NO_ADSCRIT : grupsRef.current.find((g) => g.actiu)?.id ?? "");
    setNotes("");
    setError(null);
  }, [open]);

  if (!regidor) return null;
  const valida = esDiaValid(data);
  const abans = valida ? clauGrupEnDia(regidor, diaAnterior(data), index.grupPerId) : "";
  const ultimTram = regidor.adscripcions[regidor.adscripcions.length - 1];
  const ultimDesde = diaDe(ultimTram?.desde);
  const alta = diaDe(regidor.dataAlta);
  const baixa = diaDe(regidor.dataBaixa);
  const errData = !valida
    ? "Indica la data del canvi."
    : ultimDesde && data <= ultimDesde
      ? `Ha de ser posterior a l'últim canvi (${formatDia(ultimDesde)}). Per corregir trams antics, edita l'historial.`
      : alta && data <= alta
        ? `Ha de ser posterior a la presa de possessió (${formatDia(alta)}).`
        : null;
  const igual = valida && desti === abans;
  const fora = valida && baixa && data >= baixa;

  async function desa(e: React.FormEvent) {
    e.preventDefault();
    if (!regidor || errData || igual) return;
    setError(null);
    try {
      const r = await canviGrup.mutateAsync({
        id: regidor.id,
        data,
        grupId: desti && desti !== GRUP_NO_ADSCRIT ? desti : null,
        noAdscrit: desti === GRUP_NO_ADSCRIT,
        notes: textONull(notes),
      });
      const nou = infoClau(r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId ?? "", index.grupPerId);
      toastOk(`${r.nom}: ${desti === GRUP_NO_ADSCRIT ? "no adscrit/a" : nou.curt} des ${ambArticle("de", data)}`);
      onClose();
    } catch (err) {
      setError(msgError(err, "No s'ha pogut desar el canvi"));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Canvi de grup de ${regidor.nom}`} subtitle="Conserva l'acta. Els plens anteriors a la data continuaran comptant al grup d'abans." width={520}>
      <form onSubmit={desa} className="space-y-14">
        <Field label="A partir del dia *" hint={errData ? <span className="text-red-700">{errData}</span> : "Primer dia amb la situació nova."}>
          <input type="date" required value={data} onChange={(e) => setData(e.target.value)} className={controlCls} aria-invalid={!!errData} />
        </Field>

        <Field label="Nova situació *" hint={igual ? <span className="text-amber-800">Ja és la situació que tenia el dia abans.</span> : undefined}>
          <GrupSelect value={desti} onChange={setDesti} index={index} />
        </Field>

        {valida && (
          <div className="flex flex-wrap items-center gap-8 rounded-small border border-border bg-background px-10 py-8 text-[12px] text-text-secondary" aria-live="polite">
            <ClauChip clau={abans} index={index} />
            <ArrowRight size={13} aria-hidden className="text-text-tertiary" />
            <ClauChip clau={desti} index={index} className="text-text-primary" />
            <span className="w-full sm:w-auto sm:ml-auto text-text-tertiary">des {ambArticle("de", data, false)}</span>
          </div>
        )}

        {fora && (
          <p className="rounded-small border border-amber-200 bg-amber-50 px-10 py-8 text-[12px] text-amber-800">
            En aquesta data {regidor.nom} ja no tenia l&apos;acta (la va deixar {elDia(baixa)}).
          </p>
        )}

        <Field label="Notes">
          <textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} className={textareaCls} placeholder="p. ex. Abandona el grup després de la votació del pressupost" />
        </Field>

        <AvisError>{error}</AvisError>

        <div className="flex flex-wrap items-center gap-8 pt-12 border-t border-border">
          {onHistorial && (
            <ActionButton variant="ghost" size="bar" onClick={() => onHistorial(regidor)}>
              Edita l&apos;historial
            </ActionButton>
          )}
          <div className="flex gap-8 ml-auto">
            <ActionButton variant="ghost" size="bar" onClick={onClose}>
              Cancel·la
            </ActionButton>
            <ActionButton type="submit" size="bar" loading={canviGrup.isPending} disabled={!!errData || igual}>
              <Check size={14} aria-hidden /> Desa el canvi
            </ActionButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
