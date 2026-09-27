"use client";

/**
 * Avís RGPD al panell de previsualització: el document (o la carpeta) conté
 * dades personals detectades automàticament. Mostra tipus i recomptes (mai
 * valors) i, per als formats suportats, ofereix crear una còpia anonimitzada.
 * Autònom: consulta /api/drive/nodes/[id]/dades-personals.
 */

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ShieldAlert } from "lucide-react";
import { PII_ETIQUETES, type PiiTipus } from "@/lib/pii-detector";
import { anonFormatOf } from "@/lib/drive-anonimitza-core";
import { DriveAnonimitzaDialog } from "./DriveAnonimitzaDialog";

interface Resum {
  categoriaEspecial: boolean;
  tipus: { tipus: PiiTipus; count: number }[];
  nodes?: number;
}

export function DriveDadesPersonalsBanner({
  nodeId, nodeType, nom, mimetype, processatIA,
}: { nodeId: string; nodeType: "FITXER" | "CARPETA"; nom: string; mimetype?: string | null; processatIA?: string | null }) {
  const [resum, setResum] = useState<Resum | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setResum(null);
    if (processatIA === "PROCESSANT") return;
    const ctrl = new AbortController();
    fetch(`/api/drive/nodes/${nodeId}/dades-personals`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setResum(d.tipus === "CARPETA" ? d.subarbre ?? null : d.dadesPersonals ?? null);
      })
      .catch(() => null);
    return () => ctrl.abort();
  }, [nodeId, processatIA]);

  if (!resum || !resum.tipus.length) return null;
  const canAnon = nodeType === "FITXER" && !!anonFormatOf(nom, mimetype ?? null);

  return (
    <div role="note" className="rounded-small border border-amber-300 bg-amber-50 px-12 py-10 space-y-8">
      <div className="flex items-start gap-8">
        <ShieldAlert size={15} className="text-amber-700 shrink-0 mt-[1px]" />
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-amber-900">
            {nodeType === "CARPETA"
              ? `Conté dades personals (${resum.nodes ?? 1} fitxer${resum.nodes === 1 ? "" : "s"})`
              : "Conté dades personals"}
          </p>
          <p className="text-[11px] text-amber-800 mt-2 leading-relaxed">
            {resum.categoriaEspecial
              ? "Inclou indicis de categoria especial (afiliació política o salut, art. 9 RGPD). "
              : ""}
            Comparteix-lo només amb qui ho necessiti; els enllaços públics requereixen confirmació.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-4">
        {resum.tipus.map((t) => (
          <span key={t.tipus} className="text-[11px] bg-white/70 border border-amber-200 text-amber-900 px-6 py-[1px] rounded-pill">
            {PII_ETIQUETES[t.tipus] ?? t.tipus} ×{t.count}
          </span>
        ))}
      </div>
      {canAnon && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-[12px] font-medium text-amber-900 underline underline-offset-2 hover:text-amber-950"
        >
          Crear còpia anonimitzada…
        </button>
      )}
      {open && createPortal(<DriveAnonimitzaDialog nodeId={nodeId} nodeName={nom} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}
