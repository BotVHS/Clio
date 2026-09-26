"use client";

/**
 * "Compromisos i coherència" — secció del panell de detalls d'un fitxer.
 * Llança l'anàlisi (POST /api/drive/nodes/[id]/compromisos), en mostra el
 * progrés i obre l'informe complet en un diàleg: afirmacions agrupades per
 * tipus amb el veredicte en color i les fonts citades desplegables.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, ExternalLink, FileText, Loader2, RefreshCw, Scale } from "lucide-react";
import { DriveSheet, btn, formatRelativeTime } from "./preview/ui";
import {
  ETIQUETA_TIPUS,
  ETIQUETA_VEREDICTE,
  VEREDICTES,
  agrupaPerTipus,
  type AfirmacioAvaluada,
  type CompromisosResultat,
  type Veredicte,
} from "@/lib/drive-compromisos-core";

interface EstatResposta {
  estat: "CAP" | "PENDENT" | "FET" | "ERROR";
  id?: string;
  desactualitzat?: boolean;
  potAnalitzar?: boolean;
  updatedAt?: string;
  progres?: { fase: "extraccio" | "recuperacio" | "classificacio"; fet: number; total: number } | null;
  resultat?: CompromisosResultat;
  error?: string | null;
}

const CHIP: Record<Veredicte, string> = {
  CONSISTENT: "bg-green-50 text-green-700 border-green-200",
  CONTRADICCIO: "bg-red-50 text-red-700 border-red-200",
  MATISACIO: "bg-amber-50 text-amber-700 border-amber-200",
  NOVA: "bg-blue-50 text-blue-700 border-blue-200",
  NO_VERIFICABLE: "bg-background text-text-secondary border-border",
};

const FASE: Record<string, string> = {
  extraccio: "Extraient afirmacions",
  recuperacio: "Cercant posicions prèvies",
  classificacio: "Contrastant amb les fonts",
};

const ETIQUETA_FONT = { intervencio: "Intervenció", coneixement: "Base de coneixement", drive: "Drive" } as const;

function Chip({ v, count }: { v: Veredicte; count?: number }) {
  return (
    <span className={`inline-flex items-center gap-4 px-6 py-1 rounded-pill border text-[10px] font-semibold whitespace-nowrap ${CHIP[v]}`}>
      {ETIQUETA_VEREDICTE[v]}
      {count !== undefined && <span className="tabular-nums">{count}</span>}
    </span>
  );
}

export function DriveCompromisosPanel({ nodeId, nodeNom }: { nodeId: string; nodeNom: string }) {
  const [data, setData] = useState<EstatResposta | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [obert, setObert] = useState(false);
  const nodeRef = useRef(nodeId);
  nodeRef.current = nodeId;

  const carrega = useCallback(async () => {
    const forNode = nodeId;
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/compromisos`, { cache: "no-store" });
      if (nodeRef.current !== forNode) return;
      if (res.status === 403) { setData(null); setError(null); return; }
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Error carregant l'anàlisi");
      setData(await res.json());
      setError(null);
    } catch (e) {
      if (nodeRef.current === forNode) setError(e instanceof Error ? e.message : "Error de connexió");
    } finally {
      if (nodeRef.current === forNode) setLoading(false);
    }
  }, [nodeId]);

  useEffect(() => {
    setData(null); setLoading(true); setError(null); setObert(false);
    void carrega();
  }, [carrega]);

  // Sondeig mentre l'anàlisi és en curs
  useEffect(() => {
    if (data?.estat !== "PENDENT") return;
    const t = setInterval(() => void carrega(), 3000);
    return () => clearInterval(t);
  }, [data?.estat, carrega]);

  async function analitza(force: boolean) {
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/compromisos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "No s'ha pogut iniciar l'anàlisi");
      await carrega();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de connexió");
    } finally {
      setBusy(false);
    }
  }

  // Sense permís drive.ia (403) no es mostra res
  if (!loading && !data && !error) return null;

  const r = data?.estat === "FET" ? data.resultat : undefined;
  const pendent = data?.estat === "PENDENT";
  const pct = data?.progres?.total ? Math.round((data.progres.fet / data.progres.total) * 100) : 0;

  return (
    <div className="pt-4 border-t border-border">
      <p className="flex items-center gap-6 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary mb-8">
        <Scale size={12} /> Compromisos i coherència
      </p>

      {loading ? (
        <div className="h-[34px] rounded-small bg-background animate-pulse" />
      ) : pendent ? (
        <div className="space-y-6" aria-live="polite">
          <p className="flex items-center gap-6 text-[12px] text-text-secondary">
            <Loader2 size={13} className="animate-spin" />
            {FASE[data?.progres?.fase ?? "extraccio"]}
            {data?.progres?.total ? <span className="tabular-nums">· {data.progres.fet}/{data.progres.total}</span> : null}
          </p>
          <div className="h-[4px] rounded-full bg-background overflow-hidden">
            <div className="h-full bg-brand transition-all" style={{ width: `${Math.max(5, pct)}%` }} />
          </div>
        </div>
      ) : r ? (
        <div className="space-y-8">
          <div className="flex flex-wrap gap-4">
            {VEREDICTES.filter((v) => r.totals[v]).map((v) => <Chip key={v} v={v} count={r.totals[v]} />)}
            {!r.afirmacions.length && <span className="text-[12px] text-text-secondary">Cap afirmació verificable trobada.</span>}
          </div>
          {data?.desactualitzat && (
            <p className="flex items-start gap-4 text-[11px] text-amber-700">
              <AlertTriangle size={12} className="mt-1 shrink-0" /> El fitxer ha canviat des de l&apos;anàlisi.
            </p>
          )}
          <div className="flex gap-6">
            <button type="button" onClick={() => setObert(true)} className={`${btn.secondary} flex-1 !min-h-[32px] !text-[12px]`}>
              <FileText size={13} /> Veure informe
            </button>
            <button
              type="button"
              onClick={() => void analitza(true)}
              disabled={busy || data?.potAnalitzar === false}
              className={`${btn.ghost} !min-h-[32px] !px-8`}
              title="Tornar a analitzar"
              aria-label="Tornar a analitzar"
            >
              <RefreshCw size={13} className={busy ? "animate-spin" : ""} />
            </button>
          </div>
          {data?.updatedAt && <p className="text-[10px] text-text-tertiary">Analitzat {formatRelativeTime(data.updatedAt).toLowerCase()}</p>}
        </div>
      ) : (
        <div className="space-y-6">
          {data?.estat === "ERROR" && <p className="text-[12px] text-red-700">{data.error}</p>}
          <button
            type="button"
            onClick={() => void analitza(data?.estat === "ERROR")}
            disabled={busy || data?.potAnalitzar === false}
            className={`${btn.ghost} w-full !justify-start !px-8 !text-[12px]`}
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Scale size={14} />}
            {data?.estat === "ERROR" ? "Tornar-ho a provar" : "Analitzar compromisos i coherència"}
          </button>
          {data?.potAnalitzar === false && (
            <p className="text-[11px] text-text-tertiary">Cal processar el fitxer amb IA primer.</p>
          )}
        </div>
      )}
      {error && <p className="text-[12px] text-red-700 mt-6" role="alert">{error}</p>}

      {obert && r && <InformeDialog nodeId={nodeId} nodeNom={nodeNom} r={r} onClose={() => setObert(false)} />}
    </div>
  );
}

function InformeDialog({ nodeId, nodeNom, r, onClose }: { nodeId: string; nodeNom: string; r: CompromisosResultat; onClose: () => void }) {
  const [filtre, setFiltre] = useState<Veredicte | null>(null);
  const [exportant, setExportant] = useState(false);
  const [exportat, setExportat] = useState<{ id: string; nom: string } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function exporta() {
    setExportant(true); setExportError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/compromisos/export`, { method: "POST" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? "No s'ha pogut exportar");
      setExportat(body);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Error de connexió");
    } finally {
      setExportant(false);
    }
  }

  const grups = agrupaPerTipus(filtre ? r.afirmacions.filter((a) => a.veredicte === filtre) : r.afirmacions);

  return (
    <DriveSheet
      onClose={onClose}
      title="Compromisos i coherència"
      subtitle={nodeNom}
      icon={<Scale size={17} />}
      widthClass="sm:max-w-[860px]"
      zClass="z-[400]"
      bodyClassName="px-16 sm:px-20 py-14 space-y-16"
      footer={
        <div className="flex flex-wrap items-center gap-8">
          {exportat ? (
            <a href={`/arxius?obrir=${encodeURIComponent(exportat.id)}`} className="text-[12px] text-brand hover:underline truncate">
              Desat: {exportat.nom}
            </a>
          ) : exportError ? (
            <span className="text-[12px] text-red-700">{exportError}</span>
          ) : (
            <span className="text-[11px] text-text-tertiary">L&apos;informe es desa al costat del fitxer.</span>
          )}
          <button type="button" onClick={() => void exporta()} disabled={exportant || !!exportat} className={`${btn.primary} ml-auto`}>
            {exportant ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />} Exporta a DOCX
          </button>
        </div>
      }
    >
      <div className="flex items-start gap-8 rounded-small border border-amber-200 bg-amber-50 px-12 py-10 text-[12px] text-amber-800">
        <AlertTriangle size={14} className="mt-1 shrink-0" />
        <span>
          <strong>Requereix revisió humana.</strong> Els veredictes els genera un model d&apos;IA; només es mostren els que tenen una cita
          literal d&apos;una font. Comproveu cada cita abans de fer-la servir.
        </span>
      </div>

      <div className="flex flex-wrap gap-6" role="group" aria-label="Filtra per veredicte">
        <button type="button" onClick={() => setFiltre(null)} aria-pressed={!filtre}
          className={`px-8 py-2 rounded-pill border text-[11px] font-medium ${!filtre ? "bg-text-primary text-white border-text-primary" : "border-border text-text-secondary"}`}>
          Totes <span className="tabular-nums">{r.afirmacions.length}</span>
        </button>
        {VEREDICTES.filter((v) => r.totals[v]).map((v) => (
          <button key={v} type="button" onClick={() => setFiltre(filtre === v ? null : v)} aria-pressed={filtre === v}
            className={`rounded-pill ${filtre === v ? "ring-2 ring-offset-1 ring-brand" : ""}`}>
            <Chip v={v} count={r.totals[v]} />
          </button>
        ))}
      </div>

      {r.avisos.length > 0 && (
        <ul className="text-[11px] text-text-tertiary list-disc pl-16 space-y-2">
          {r.avisos.map((a) => <li key={a}>{a}</li>)}
        </ul>
      )}

      {grups.map((g) => (
        <section key={g.tipus}>
          <h3 className="text-[12px] font-semibold uppercase tracking-wide text-text-tertiary mb-6">
            {ETIQUETA_TIPUS[g.tipus]} <span className="tabular-nums">({g.items.length})</span>
          </h3>
          <div className="border border-border rounded-small divide-y divide-border">
            {g.items.map((a) => <FilaAfirmacio key={a.id} a={a} />)}
          </div>
        </section>
      ))}
      {!grups.length && <p className="text-[13px] text-text-secondary">Cap afirmació.</p>}
    </DriveSheet>
  );
}

function FilaAfirmacio({ a }: { a: AfirmacioAvaluada }) {
  const [obert, setObert] = useState(a.veredicte === "CONTRADICCIO");
  return (
    <div className="px-12 py-10">
      <button type="button" onClick={() => setObert((o) => !o)} aria-expanded={obert} className="w-full flex items-start gap-8 text-left">
        {obert ? <ChevronDown size={14} className="mt-2 shrink-0 text-text-tertiary" /> : <ChevronRight size={14} className="mt-2 shrink-0 text-text-tertiary" />}
        <span className="flex-1 min-w-0 text-[13px] text-text-primary">{a.text}</span>
        <Chip v={a.veredicte} />
      </button>
      {obert && (
        <div className="mt-8 ml-22 space-y-8 text-[12px]">
          <blockquote className="border-l-2 border-border pl-8 italic text-text-secondary">«{a.cita}»</blockquote>
          {a.explicacio && <p className="text-text-primary">{a.explicacio}</p>}
          {a.fonts.length > 0 && (
            <ul className="space-y-6">
              {a.fonts.map((f, i) => (
                <li key={`${f.tipus}-${f.id}-${i}`} className="rounded-small bg-background px-10 py-8">
                  <a href={f.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 font-medium text-brand hover:underline">
                    {ETIQUETA_FONT[f.tipus]} · {f.titol}
                    {f.data && <span className="text-text-tertiary font-normal">({new Date(f.data).toLocaleDateString("ca-ES")})</span>}
                    <ExternalLink size={11} />
                  </a>
                  <p className="mt-4 italic text-text-secondary">«{f.fragment}»</p>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[10px] text-text-tertiary">Requereix revisió humana</p>
        </div>
      )}
    </div>
  );
}
