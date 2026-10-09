"use client";

/**
 * Formulari d'un text de la Base de Coneixement (modal): alta amb text
 * enganxat o edició de les metadades d'un text existent.
 */

import { useEffect, useState } from "react";
import { ActionButton, Field, Modal, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import {
  TIPUS_TEXT_CONEIXEMENT,
  TIPUS_TEXT_CONEIXEMENT_LABEL,
  normalitzaEtiquetes,
  type TextConeixement,
  type TipusTextConeixement,
} from "@/lib/municipi-coneixement-api";
import { XipsInput } from "./editors";
import { useCreaText, usePatchText } from "./useConeixement";

interface Estat {
  titol: string;
  tipus: TipusTextConeixement;
  tema: string;
  etiquetes: string[];
  descripcio: string;
  font: string;
  data: string;
  text: string;
}

function inicial(t?: TextConeixement | null): Estat {
  return {
    titol: t?.titol ?? "",
    tipus: t?.tipus ?? "ALTRE",
    tema: t?.tema ?? "",
    etiquetes: t?.etiquetes ?? [],
    descripcio: t?.descripcio ?? "",
    font: t?.font ?? "",
    data: t?.data?.slice(0, 10) ?? "",
    text: "",
  };
}

export function TextForm({
  open,
  onClose,
  text,
  temes = [],
  etiquetes = [],
  onCreat,
}: {
  open: boolean;
  onClose: () => void;
  /** Si n'hi ha, edita les metadades; si no, alta amb text enganxat */
  text?: TextConeixement | null;
  temes?: string[];
  etiquetes?: string[];
  onCreat?: (id: string) => void;
}) {
  const toast = useToast();
  const crea = useCreaText();
  const patch = usePatchText(text?.id ?? "");
  const [f, setF] = useState<Estat>(() => inicial(text));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setF(inicial(text));
      setError(null);
    }
  }, [open, text]);
  const edicio = !!text;
  const pendent = crea.isPending || patch.isPending;
  const canvia = (c: Partial<Estat>) => setF((x) => ({ ...x, ...c }));

  const envia = (e: React.FormEvent) => {
    e.preventDefault();
    if (!f.titol.trim()) return setError("Escriu un títol.");
    if (!edicio && !f.text.trim()) return setError("Enganxa-hi el text.");
    setError(null);
    const dades = {
      titol: f.titol.trim(),
      tipus: f.tipus,
      tema: f.tema.trim() || null,
      etiquetes: normalitzaEtiquetes(f.etiquetes),
      descripcio: f.descripcio.trim() || null,
      font: f.font.trim() || null,
      data: f.data || null,
    };
    if (edicio) {
      patch.mutate(dades, {
        onSuccess: () => {
          toast.success("Canvis desats");
          onClose();
        },
        onError: (err) => setError(errorText(err)),
      });
    } else {
      crea.mutate(
        { dades: { ...dades, text: f.text } },
        {
          onSuccess: (t) => {
            toast.success("Text afegit a la Base de Coneixement");
            onClose();
            onCreat?.(t.id);
          },
          onError: (err) => setError(errorText(err)),
        }
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !pendent && onClose()}
      title={edicio ? "Edita les dades del text" : "Enganxa un text"}
      subtitle={edicio ? undefined : "Per a notícies, correus, fragments d'informes o qualsevol text que no tinguis en un fitxer."}
      width={640}
    >
      <form onSubmit={envia} className="space-y-12" noValidate>
        <Field label="Títol">
          <input value={f.titol} onChange={(e) => canvia({ titol: e.target.value })} maxLength={300} autoFocus className={controlCls} placeholder="P. ex. Ordenança de civisme (2023)" />
        </Field>
        <div className="grid gap-10 sm:grid-cols-2">
          <Field label="Tipus">
            <select value={f.tipus} onChange={(e) => canvia({ tipus: e.target.value as TipusTextConeixement })} className={controlCls}>
              {TIPUS_TEXT_CONEIXEMENT.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_TEXT_CONEIXEMENT_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Tema">
            <input value={f.tema} onChange={(e) => canvia({ tema: e.target.value })} list="text-form-temes" maxLength={80} className={controlCls} placeholder="P. ex. Seguretat" />
            <datalist id="text-form-temes">
              {temes.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <Field label="Data del document">
            <input type="date" value={f.data} onChange={(e) => canvia({ data: e.target.value })} className={controlCls} />
          </Field>
          <Field label="Font" hint="URL, publicació o institució d'origen">
            <input value={f.font} onChange={(e) => canvia({ font: e.target.value })} maxLength={500} className={controlCls} />
          </Field>
        </div>
        <XipsInput label="Etiquetes" valor={f.etiquetes} onChange={(etiquetes) => canvia({ etiquetes })} suggeriments={etiquetes} normalitza={(s) => s.trim().toLowerCase()} />
        <Field label="Descripció" hint="Per a què serveix aquest text (opcional)">
          <textarea value={f.descripcio} onChange={(e) => canvia({ descripcio: e.target.value })} rows={2} maxLength={2000} className={`${textareaCls} resize-y`} />
        </Field>
        {!edicio && (
          <Field label="Text" hint={f.text ? `${f.text.length.toLocaleString("ca-ES")} caràcters` : undefined}>
            <textarea value={f.text} onChange={(e) => canvia({ text: e.target.value })} rows={10} maxLength={1_000_000} className={`${textareaCls} resize-y`} placeholder="Enganxa aquí el text complet…" />
          </Field>
        )}
        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
          <ActionButton variant="secondary" onClick={onClose} disabled={pendent}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={pendent}>
            {edicio ? "Desa els canvis" : "Afegeix el text"}
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
