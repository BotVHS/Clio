"use client";

/**
 * Confirmació RGPD per crear un enllaç PÚBLIC d'un element amb dades personals.
 *
 * Ús (DriveShareModal):
 *   const dp = useDadesPersonalsConfirm();
 *   const res = await dp.postShare(nodeId, { tipus: "PUBLIC", ... }); // null = cancel·lat
 *   ...
 *   {dp.element}
 *
 * El servidor respon 409 (code DADES_PERSONALS_CONFIRMACIO) si cal confirmar;
 * aleshores es demana el motiu i es reenvia amb {confirmaDadesPersonals, motiu}.
 */

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ShieldAlert } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import { PII_ETIQUETES, type PiiTipus } from "@/lib/pii-detector";

const CODE = "DADES_PERSONALS_CONFIRMACIO";
const MOTIU_MIN = 10;

interface Resum {
  nodes: number;
  categoriaEspecial: boolean;
  tipus: { tipus: PiiTipus; count: number }[];
}

export function useDadesPersonalsConfirm() {
  const [pending, setPending] = useState<Resum | null>(null);
  const [motiu, setMotiu] = useState("");
  const resolver = useRef<((motiu: string | null) => void) | null>(null);

  function ask(resum: Resum): Promise<string | null> {
    setMotiu("");
    setPending(resum);
    return new Promise((resolve) => { resolver.current = resolve; });
  }

  function finish(value: string | null) {
    resolver.current?.(value);
    resolver.current = null;
    setPending(null);
  }

  async function postShare(nodeId: string, body: Record<string, unknown>): Promise<Response | null> {
    const post = (b: Record<string, unknown>) => fetch(`/api/drive/nodes/${nodeId}/share`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b),
    });
    const res = await post(body);
    if (res.status !== 409) return res;
    const data = await res.clone().json().catch(() => null);
    if (data?.code !== CODE || !data.dadesPersonals) return res;
    const m = await ask(data.dadesPersonals as Resum);
    if (m === null) return null;
    return post({ ...body, confirmaDadesPersonals: true, motiu: m });
  }

  const element = pending && typeof document !== "undefined" ? createPortal(
    <DriveSheet
      onClose={() => finish(null)}
      title="Enllaç públic amb dades personals"
      icon={<ShieldAlert size={17} />}
      zClass="z-[400]"
      mobile="bottom"
      bodyClassName="px-16 sm:px-20 py-14"
      footer={
        <div className="flex justify-end gap-8">
          <button type="button" className={btn.ghost} onClick={() => finish(null)}>Cancel·lar</button>
          <button
            type="button"
            className={btn.danger}
            disabled={motiu.trim().length < MOTIU_MIN}
            onClick={() => finish(motiu.trim())}
          >
            Crear l&apos;enllaç igualment
          </button>
        </div>
      }
    >
      <div className="space-y-12">
        <p className="text-[13px] text-text-primary leading-relaxed">
          {pending.nodes > 1 ? `${pending.nodes} fitxers d'aquest element contenen` : "Aquest element conté"} dades personals.
          Qualsevol persona amb l&apos;enllaç hi tindrà accés sense iniciar sessió.
          {pending.categoriaEspecial && (
            <strong className="block mt-6 text-red-700">
              Hi ha indicis de categoria especial (afiliació política o salut, art. 9 RGPD).
            </strong>
          )}
        </p>
        <div className="flex flex-wrap gap-4">
          {pending.tipus.map((t) => (
            <span key={t.tipus} className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 px-6 py-[1px] rounded-pill">
              {PII_ETIQUETES[t.tipus] ?? t.tipus} ×{t.count}
            </span>
          ))}
        </div>
        <label className="block">
          <span className="text-[12px] font-medium text-text-secondary">Motiu (queda registrat a l&apos;auditoria)</span>
          <textarea
            data-autofocus
            value={motiu}
            onChange={(e) => setMotiu(e.target.value)}
            maxLength={500}
            rows={3}
            className={`${inputClass} mt-4 resize-y`}
            placeholder="P. ex.: enviar la convocatòria a la gestoria que tramita les altes"
          />
        </label>
        <p className="text-[11px] text-text-tertiary">
          Considera crear abans una còpia anonimitzada des del panell del fitxer.
        </p>
      </div>
    </DriveSheet>,
    document.body
  ) : null;

  return { postShare, element };
}
