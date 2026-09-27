"use client";

/**
 * Secció "Comunicat de premsa" del panell de detalls d'un fitxer: estat
 * (esborrany → aprovat → embargat → publicat / retirat), selector de data
 * d'embargament i enllaç públic resultant. Vegeu lib/drive-comunicat-core.ts.
 */

import { useCallback, useEffect, useState } from "react";
import { Check, Clock, Copy, Loader2, Newspaper } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  COMUNICAT_LABEL, TRANSICIONS, formatRestant, isEmbargoed, type ComunicatEstat,
} from "@/lib/drive-comunicat-core";
import { btn, inputClass } from "./preview/ui";

interface ComunicatData {
  comunicat: {
    estat: ComunicatEstat;
    embargoFins: string | null;
    aprovatAt: string | null;
    publicatAt: string | null;
    aprovatPer: { id: string; name: string | null } | null;
  } | null;
  share: { id: string; actiuDes: string | null; token: string | null } | null;
  canEdit: boolean;
  canManage: boolean;
}

const PASSOS: ComunicatEstat[] = ["ESBORRANY", "APROVAT", "EMBARGAT", "PUBLICAT"];

const ACCIO: Record<ComunicatEstat, string> = {
  ESBORRANY: "Tornar a esborrany",
  APROVAT: "Aprovar",
  EMBARGAT: "Embargar",
  PUBLICAT: "Publicar ara",
  RETIRAT: "Retirar",
};

function fmt(d: string | null): string {
  return d ? new Date(d).toLocaleString("ca-ES", { dateStyle: "medium", timeStyle: "short" }) : "";
}

/** Valor per defecte de <input type="datetime-local">: demà a les 9:00 (hora local). */
function defaultEmbargo(): string {
  const d = new Date(Date.now() + 86_400_000);
  d.setHours(9, 0, 0, 0);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function EmbargoBadge({ until }: { until: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!isEmbargoed(until, now)) return null;
  return (
    <span className="inline-flex items-center gap-4 px-8 py-2 rounded-pill bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium" title={`Falten ${formatRestant(until, now)}`}>
      <Clock size={11} /> Embargat fins {fmt(until)}
    </span>
  );
}

export function DriveComunicatSection({ nodeId }: { nodeId: string }) {
  const { toast } = useToast();
  const [data, setData] = useState<ComunicatData | null>(null);
  const [busy, setBusy] = useState(false);
  const [embargo, setEmbargo] = useState(defaultEmbargo);
  const [showEmbargo, setShowEmbargo] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/comunicat`);
      setData(res.ok ? await res.json() : null);
    } catch {
      setData(null);
    }
  }, [nodeId]);

  useEffect(() => { setData(null); setShowEmbargo(false); load(); }, [load]);

  async function transition(estat: ComunicatEstat) {
    setBusy(true);
    try {
      const body: Record<string, unknown> = { estat };
      if (estat === "EMBARGAT") body.embargoFins = new Date(embargo).toISOString();
      const res = await fetch(`/api/drive/nodes/${nodeId}/comunicat`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.error || "No s'ha pogut canviar l'estat", "error"); return; }
      setData(d);
      setShowEmbargo(false);
      toast(`Comunicat: ${COMUNICAT_LABEL[estat].toLowerCase()}`, "success");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/share/${token}`);
      toast("Enllaç copiat", "success");
    } catch {
      toast("No s'ha pogut copiar", "error");
    }
  }

  if (!data) return null;
  const com = data.comunicat;

  const header = (
    <div className="flex items-center gap-6 mb-8">
      <span className="text-text-tertiary"><Newspaper size={12} /></span>
      <p className="text-section-label uppercase text-text-tertiary">Comunicat de premsa</p>
      {com?.estat === "EMBARGAT" && com.embargoFins && <span className="ml-auto"><EmbargoBadge until={com.embargoFins} /></span>}
    </div>
  );

  if (!com) {
    if (!data.canEdit) return null;
    return (
      <div>
        {header}
        <button type="button" className={`${btn.ghost} w-full !justify-start !px-8 !text-[12px]`} disabled={busy} onClick={() => transition("ESBORRANY")}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Newspaper size={14} />} Marcar com a comunicat de premsa
        </button>
      </div>
    );
  }

  const estat = com.estat;
  const idx = PASSOS.indexOf(estat);
  const next = TRANSICIONS[estat].filter((t) => t !== estat || t === "EMBARGAT");
  const canAct = (t: ComunicatEstat) => (t === "ESBORRANY" ? data.canEdit : data.canManage);

  return (
    <div>
      {header}

      {/* Stepper */}
      <ol className="flex items-center gap-4 mb-10" aria-label="Estat del comunicat">
        {PASSOS.map((p, i) => {
          const done = estat !== "RETIRAT" && i < idx;
          const current = p === estat;
          return (
            <li key={p} className="flex items-center gap-4 flex-1 min-w-0">
              <span
                aria-current={current ? "step" : undefined}
                className={`w-[18px] h-[18px] rounded-full flex items-center justify-center text-[10px] shrink-0 ${
                  current ? "bg-brand text-white" : done ? "bg-brand-light text-brand" : "bg-background border border-border text-text-tertiary"
                }`}
              >
                {done ? <Check size={10} /> : i + 1}
              </span>
              <span className={`text-[11px] truncate ${current ? "text-text-primary font-medium" : "text-text-tertiary"}`}>{COMUNICAT_LABEL[p]}</span>
            </li>
          );
        })}
      </ol>
      {estat === "RETIRAT" && (
        <p className="text-[12px] text-red-600 mb-8">Comunicat retirat: l&apos;enllaç públic s&apos;ha eliminat.</p>
      )}

      <dl className="text-[11px] text-text-tertiary space-y-2 mb-8">
        {com.aprovatAt && <div>Aprovat {fmt(com.aprovatAt)}{com.aprovatPer?.name ? ` per ${com.aprovatPer.name}` : ""}</div>}
        {com.publicatAt && <div>Publicat {fmt(com.publicatAt)}</div>}
      </dl>

      {data.share?.token && (estat === "EMBARGAT" || estat === "PUBLICAT") && (
        <button type="button" className={`${btn.ghost} w-full !justify-start !px-8 !text-[12px]`} onClick={() => copyLink(data.share!.token!)}>
          <Copy size={14} /> Copiar l&apos;enllaç públic
        </button>
      )}

      {showEmbargo && (
        <div className="space-y-6 my-8">
          <label htmlFor={`embargo-${nodeId}`} className="text-[12px] text-text-secondary">Embargat fins a</label>
          <input
            id={`embargo-${nodeId}`}
            type="datetime-local"
            value={embargo}
            onChange={(e) => setEmbargo(e.target.value)}
            className={inputClass}
          />
          <div className="flex gap-6">
            <button type="button" className={btn.primary} disabled={busy || !embargo} onClick={() => transition("EMBARGAT")}>
              {busy && <Loader2 size={14} className="animate-spin" />} Desar embargament
            </button>
            <button type="button" className={btn.ghost} onClick={() => setShowEmbargo(false)}>Cancel·lar</button>
          </div>
        </div>
      )}

      {!showEmbargo && (
        <div className="flex flex-wrap gap-6">
          {next.filter(canAct).map((t) => (
            <button
              key={t}
              type="button"
              disabled={busy}
              className={`${t === "RETIRAT" ? btn.ghost : btn.secondary} !text-[12px] !min-h-[30px]`}
              onClick={() => (t === "EMBARGAT" ? setShowEmbargo(true) : transition(t))}
            >
              {t === "EMBARGAT" && estat === "EMBARGAT" ? "Canviar data" : ACCIO[t]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
