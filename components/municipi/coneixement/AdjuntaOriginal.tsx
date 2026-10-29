"use client";

/**
 * Diàleg per adjuntar (o substituir) el fitxer original d'un text de la Base de
 * Coneixement que ja existeix: tria del fitxer i, opcionalment, tornar a
 * extreure'n el text.
 */

import { useEffect, useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { ActionButton, Modal } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { midaFitxer } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import { EXTENSIONS_CONEIXEMENT, useAdjuntaOriginalText, validaFitxer } from "./useConeixement";

export function AdjuntaOriginal({ open, onClose, textId, teFitxer, teText }: { open: boolean; onClose: () => void; textId: string; teFitxer: boolean; teText: boolean }) {
  const toast = useToast();
  const adjunta = useAdjuntaOriginalText(textId);
  const input = useRef<HTMLInputElement>(null);
  const [fitxer, setFitxer] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [substituirText, setSubstituirText] = useState(!teText);

  useEffect(() => {
    if (open) {
      setFitxer(null);
      setError(null);
      setSubstituirText(!teText);
    }
  }, [open, teText]);

  const tria = (f: File | null | undefined) => {
    if (!f) return;
    const motiu = validaFitxer(f);
    setError(motiu);
    setFitxer(motiu ? null : f);
  };

  const envia = () => {
    if (!fitxer) return;
    adjunta.mutate(
      { file: fitxer, substituirText },
      {
        onSuccess: (r) => {
          toast.success(r.substituit ? "Original substituït" : "Original adjuntat");
          onClose();
        },
        onError: (e) => setError(errorText(e)),
      }
    );
  };

  return (
    <Modal open={open} onClose={onClose} title={teFitxer ? "Substituir el document original" : "Adjuntar el document original"} width={480}>
      <div className="space-y-12">
        <p className="text-[13px] text-text-secondary leading-relaxed">
          {teFitxer
            ? "El fitxer nou substituirà l'original actual, que s'esborrarà."
            : "Es desarà el fitxer tal com és (PDF, DOCX, TXT o MD, fins a 25 MB) i es podrà descarregar des d'aquesta fitxa."}
        </p>
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            tria(e.dataTransfer.files?.[0]);
          }}
          className="w-full rounded-card border border-dashed border-border bg-slate-50/60 px-14 py-18 text-center hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <FileUp size={18} className="mx-auto text-text-tertiary" aria-hidden />
          {fitxer ? (
            <span className="mt-6 block text-[13px] font-semibold text-text-primary break-all">
              {fitxer.name} <span className="font-normal text-text-secondary">· {midaFitxer(fitxer.size)}</span>
            </span>
          ) : (
            <span className="mt-6 block text-[13px] text-text-secondary">
              Arrossega-hi el fitxer o <span className="font-semibold text-brand">tria&apos;l</span>
            </span>
          )}
        </button>
        <input ref={input} type="file" accept={EXTENSIONS_CONEIXEMENT.join(",")} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => tria(e.target.files?.[0])} />
        <label className="flex items-start gap-8 text-[13px] text-text-primary">
          <input type="checkbox" className="mt-2" checked={substituirText} onChange={(e) => setSubstituirText(e.target.checked)} />
          <span>
            Torna a extreure el text del fitxer
            <span className="block text-[12px] text-text-secondary">
              {teText ? "Si no ho marques, es conserva el text actual (també les correccions que hi hagis fet)." : "Aquest text no té contingut: es recomana extreure'l del fitxer."}
            </span>
          </span>
        </label>
        {error && (
          <p role="alert" className="text-[12px] text-rose-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
          <ActionButton variant="secondary" onClick={onClose}>
            Cancel·la
          </ActionButton>
          <ActionButton variant="primary" onClick={envia} loading={adjunta.isPending} disabled={!fitxer}>
            {teFitxer ? "Substitueix" : "Adjunta"}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
