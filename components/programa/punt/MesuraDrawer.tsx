"use client";

/**
 * Panell lateral d'una mesura: edició completa (formulari del catàleg),
 * traçabilitat (origen i derivats) i fil de comentaris de l'element.
 */

import { useEffect, useState } from "react";
import { GitBranch, Lightbulb, Lock, MessageSquareQuote, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import type { ElementDTO } from "@/lib/programa/types";
import { TIPUS_CATALEG } from "@/lib/programa/tipus";
import { CardLabel, EstatElementChip, IconaTipus, Modal, OrigenBadge, fa } from "../ui";
import { ElementFields, valorsABody, type ElementFormValues } from "../ElementForm";
import { ComentarisThread } from "./ComentarisThread";
import { missatgeError, usePuntCtx } from "./PuntContext";

function inicials(m: ElementDTO): ElementFormValues {
  return {
    titol: m.titol,
    contingut: m.contingut ?? "",
    dades: m.dades ?? {},
    estat: m.estat,
    prioritat: m.prioritat,
    data: m.data ? m.data.slice(0, 10) : null,
    assignatId: m.assignat?.id ?? null,
    dataLimit: m.dataLimit ? m.dataLimit.slice(0, 10) : null,
    confidencial: m.confidencial,
  };
}

export function MesuraDrawer({ mesura, onClose }: { mesura: ElementDTO | null; onClose: () => void }) {
  const { mut, potModificar, esBloquejat, elements, assignables, anarA } = usePuntCtx();
  const { success, error } = useToast();
  const [values, setValues] = useState<ElementFormValues | null>(mesura ? inicials(mesura) : null);
  const [brut, setBrut] = useState(false);

  useEffect(() => {
    if (mesura && !brut) setValues(inicials(mesura));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesura?.id, mesura?.updatedAt]);
  useEffect(() => { setBrut(false); }, [mesura?.id]);

  if (!mesura || !values) return null;
  const editable = potModificar(mesura);
  const parent = mesura.parentId ? elements.find((e) => e.id === mesura.parentId) : null;

  const desa = async () => {
    if (!values.titol.trim()) return;
    try {
      await mut.actualitzar.mutateAsync({ id: mesura.id, ...valorsABody("MESURA", values) });
      setBrut(false);
      success("Mesura desada");
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut desar la mesura"));
    }
  };

  return (
    <Modal
      open
      drawer
      width={680}
      onClose={onClose}
      title={mesura.titol}
      subtitle={`${TIPUS_CATALEG.MESURA.estats[mesura.estat]} · actualitzada ${fa(mesura.updatedAt)}`}
      footer={
        editable ? (
          <>
            {brut && <span className="text-[11px] text-amber-700 mr-auto">Canvis sense desar</span>}
            <Button variant="ghost" size="sm" onClick={onClose}>Tancar</Button>
            <Button size="sm" onClick={desa} loading={mut.actualitzar.isPending} disabled={!brut || !values.titol.trim()}>Desar canvis</Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={onClose}>Tancar</Button>
        )
      }
    >
      <div className="flex items-center gap-6 flex-wrap">
        <EstatElementChip tipus="MESURA" estat={mesura.estat} />
        <OrigenBadge origen={mesura.origen} detall={mesura.origenDetall} />
        {mesura.autor && <span className="text-[11px] text-text-tertiary">Proposada per {mesura.autor.name}</span>}
      </div>

      {esBloquejat("MESURA") && (
        <p className="flex items-center gap-8 text-[12px] text-green-800 bg-green-50 border border-green-200 rounded-card px-12 py-8">
          <Lock size={13} aria-hidden /> El punt està aprovat: la mesura és de només lectura fins que es reobri.
        </p>
      )}

      {(parent || mesura.derivats.length > 0) && (
        <div className="border border-border rounded-card p-12 space-y-6">
          <CardLabel icon={GitBranch}>Traçabilitat</CardLabel>
          {parent && (
            <button type="button" onClick={() => { onClose(); anarA(parent.tipus === "IDEA" ? "idees" : "escolta"); }} className="flex items-center gap-6 text-[12px] text-text-primary hover:text-brand">
              {parent.tipus === "IDEA" ? <Lightbulb size={12} aria-hidden /> : <MessageSquareQuote size={12} aria-hidden />}
              Origen ({TIPUS_CATALEG[parent.tipus].label.toLowerCase()}): <strong className="font-semibold">{parent.titol}</strong>
            </button>
          )}
          {mesura.derivats.map((d) => (
            <p key={d.id} className="flex items-center gap-6 text-[12px] text-text-secondary">
              <IconaTipus tipus={d.tipus} size={12} /> {TIPUS_CATALEG[d.tipus].label}: {d.titol}
            </p>
          ))}
        </div>
      )}

      <fieldset disabled={!editable} className="disabled:opacity-90">
        <ElementFields tipus="MESURA" values={values} onChange={(v) => { setValues(v); setBrut(true); }} assignables={assignables} />
      </fieldset>

      <div className="pt-8 border-t border-border">
        <CardLabel icon={MessageSquare}>Comentaris sobre la mesura</CardLabel>
        <ComentarisThread elementId={mesura.id} placeholder="Comenta aquesta mesura… (Ctrl+Enter)" />
      </div>
    </Modal>
  );
}
