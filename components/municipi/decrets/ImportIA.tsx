"use client";

/**
 * Importació massiva de decrets (centenars de fitxers: es pugen en lots de 20,
 * un darrere l'altre, amb progrés) i panell de l'anàlisi IA amb el model propi
 * a RunPod (progrés en directe, analitzar pendents, reanalitzar-ho tot).
 */

import { useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BrainCircuit, CheckCircle2, Copy, Cpu, FileUp, Loader2, RefreshCw, Sparkles, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useDecretsIaProgres } from "@/lib/hooks";
import type { DecretCoincident, ResultatImportDecret } from "@/lib/types";
import { BarraProgres, SeccioCard } from "./ui";

const MIDA_LOT = 20;
const MAX_BYTES = 15 * 1024 * 1024;
const FORMATS = /\.(pdf|docx|doc|txt)$/i;

interface EstatPujada {
  total: number;
  enviats: number;
  creats: number;
  /** Fitxers amb el mateix contingut que un decret ja importat (no s'han creat) */
  duplicats: { fitxer: string; decret: DecretCoincident }[];
  errors: { fitxer: string; error: string }[];
  actiu: boolean;
  aturat?: boolean;
}

export function ImportIA() {
  const { slug, apiBase, basePath } = useMunicipi();
  const queryClient = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const cancel = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [pujada, setPujada] = useState<EstatPujada | null>(null);

  const refresca = () => {
    queryClient.invalidateQueries({ queryKey: ["municipi-decrets", slug] });
    queryClient.invalidateQueries({ queryKey: ["municipi-decrets-ia", slug] });
    queryClient.invalidateQueries({ queryKey: ["municipi-decrets-stats", slug] });
  };

  async function pujaFitxers(llista: FileList | File[]) {
    const tots = Array.from(llista);
    const valids = tots.filter((f) => FORMATS.test(f.name) && f.size <= MAX_BYTES);
    const rebutjats = tots
      .filter((f) => !valids.includes(f))
      .map((f) => ({ fitxer: f.name, error: FORMATS.test(f.name) ? "Massa gran (màxim 15 MB)" : "Format no suportat" }));
    if (!valids.length) {
      toastError("Selecciona fitxers PDF, DOCX o TXT (màxim 15 MB cadascun)");
      return;
    }
    cancel.current = false;
    const estat: EstatPujada = { total: valids.length, enviats: 0, creats: 0, duplicats: [], errors: rebutjats, actiu: true };
    setPujada({ ...estat });

    for (let i = 0; i < valids.length; i += MIDA_LOT) {
      if (cancel.current) {
        estat.aturat = true;
        break;
      }
      const lot = valids.slice(i, i + MIDA_LOT);
      const fd = new FormData();
      lot.forEach((f) => fd.append("files", f));
      try {
        const res = await fetch(`${apiBase}/decrets/import`, { method: "POST", body: fd });
        const data = (await res.json().catch(() => ({}))) as {
          created?: number;
          results?: ResultatImportDecret[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
        estat.creats += data.created ?? 0;
        for (const r of data.results ?? []) {
          if (r.duplicat) estat.duplicats.push({ fitxer: r.filename, decret: r.duplicat });
          else if (!r.ok) estat.errors.push({ fitxer: r.filename, error: r.error ?? "Error" });
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Error de xarxa";
        lot.forEach((f) => estat.errors.push({ fitxer: f.name, error: msg }));
      }
      estat.enviats += lot.length;
      setPujada({ ...estat, errors: [...estat.errors], duplicats: [...estat.duplicats] });
      refresca();
    }
    estat.actiu = false;
    setPujada({ ...estat, errors: [...estat.errors], duplicats: [...estat.duplicats] });
    if (estat.creats) toastSuccess(`${estat.creats} decret${estat.creats === 1 ? "" : "s"} importat${estat.creats === 1 ? "" : "s"}`);
    if (estat.duplicats.length) toastSuccess(`${estat.duplicats.length} fitxer${estat.duplicats.length === 1 ? "" : "s"} ja importat${estat.duplicats.length === 1 ? "" : "s"}: no s'han duplicat`);
    if (estat.errors.length) toastError(`${estat.errors.length} fitxer${estat.errors.length === 1 ? "" : "s"} amb error`);
    refresca();
  }

  return (
    <div className="space-y-14">
      <SeccioCard titol="Importa decrets" icon={<FileUp size={13} />}>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length && !pujada?.actiu) void pujaFitxers(e.dataTransfer.files);
          }}
          onClick={() => !pujada?.actiu && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          aria-label="Importa decrets: arrossega fitxers o prem per seleccionar-los"
          aria-disabled={pujada?.actiu || undefined}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !pujada?.actiu) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`cursor-pointer border-2 border-dashed rounded-card p-20 text-center transition-all ${
            dragging ? "border-brand/50 bg-brand-light/50" : "border-border hover:border-brand/40 hover:bg-brand-light/30"
          } ${pujada?.actiu ? "opacity-60 cursor-wait" : ""}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx,.doc,.txt"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) void pujaFitxers(e.target.files);
              e.target.value = "";
            }}
          />
          <span className="mx-auto w-[40px] h-[40px] rounded-full bg-brand-light text-brand flex items-center justify-center">
            <FileUp size={18} aria-hidden />
          </span>
          <p className="text-[13px] font-semibold text-text-primary mt-8">Arrossega decrets o fes clic per seleccionar-los</p>
          <p className="text-[11px] text-text-secondary mt-3">PDF · DOCX · TXT — pots seleccionar-ne centenars alhora (es pugen de {MIDA_LOT} en {MIDA_LOT}). Els que ja hi són (mateix contingut) no es dupliquen.</p>
        </div>

        {pujada && (
          <div className="mt-12 space-y-8">
            <div className="flex items-center gap-8 text-[12px]">
              {pujada.actiu ? <Loader2 size={13} className="animate-spin text-brand" aria-hidden /> : <CheckCircle2 size={13} className="text-emerald-600" aria-hidden />}
              <span className="flex-1 min-w-0 tabular-nums text-text-secondary" aria-live="polite">
                {pujada.enviats} / {pujada.total} fitxers enviats · <span className="text-emerald-700 font-semibold">{pujada.creats} importats</span>
                {pujada.duplicats.length > 0 && <span className="text-amber-700"> · {pujada.duplicats.length} ja importats</span>}
                {pujada.errors.length > 0 && <span className="text-red-600"> · {pujada.errors.length} errors</span>}
                {pujada.aturat && " · aturat"}
              </span>
              {pujada.actiu && (
                <ActionButton size="sm" variant="ghost" onClick={() => (cancel.current = true)}>
                  <X size={12} aria-hidden /> Atura
                </ActionButton>
              )}
            </div>
            <BarraProgres value={pujada.total ? (pujada.enviats / pujada.total) * 100 : 0} label="Progrés de la importació" />
            {pujada.duplicats.length > 0 && (
              <details className="text-[12px]">
                <summary className="cursor-pointer text-amber-800 font-medium">
                  <Copy size={11} className="inline mr-4 -mt-[2px]" aria-hidden />
                  Ja importats, no s&apos;han duplicat ({pujada.duplicats.length})
                </summary>
                <ul className="mt-6 max-h-[160px] overflow-y-auto space-y-2 text-text-secondary">
                  {pujada.duplicats.map((d, i) => (
                    <li key={i} className="truncate">
                      <span className="font-mono">{d.fitxer}</span> — mateix contingut que{" "}
                      <Link href={`${basePath}/decrets/${d.decret.id}`} className="text-brand hover:underline">
                        {d.decret.numero ? `${d.decret.numero} · ` : ""}{d.decret.titol}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {pujada.errors.length > 0 && (
              <details className="text-[12px]">
                <summary className="cursor-pointer text-red-700 font-medium">Fitxers amb error ({pujada.errors.length})</summary>
                <ul className="mt-6 max-h-[160px] overflow-y-auto space-y-2 text-text-secondary">
                  {pujada.errors.map((e, i) => (
                    <li key={i} className="truncate"><span className="font-mono">{e.fitxer}</span> — {e.error}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </SeccioCard>

      <PanellIA onRefresca={refresca} />
    </div>
  );
}

// ─── Processament IA ─────────────────────────────────────────────────────────

function PanellIA({ onRefresca }: { onRefresca: () => void }) {
  const { slug, apiBase } = useMunicipi();
  const { success: toastSuccess, error: toastError } = useToast();
  const queryClient = useQueryClient();
  const { data: p, isLoading } = useDecretsIaProgres(slug);
  const [enviant, setEnviant] = useState<null | "pendents" | "tot" | "emb">(null);
  const [confirmaTot, setConfirmaTot] = useState(false);

  async function encua(mode: "pendents" | "tot") {
    setEnviant(mode);
    try {
      const res = await fetch(`${apiBase}/decrets/ia`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "tot" ? { force: true } : { pendents: true }),
      });
      const d = (await res.json().catch(() => ({}))) as { encuats?: number; error?: string };
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      toastSuccess(d.encuats ? `${d.encuats} decrets encuats per a l'anàlisi` : "No hi ha cap decret per analitzar");
      queryClient.invalidateQueries({ queryKey: ["municipi-decrets-ia", slug] });
      onRefresca();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut encuar l'anàlisi");
    } finally {
      setEnviant(null);
      setConfirmaTot(false);
    }
  }

  async function embeddings() {
    setEnviant("emb");
    try {
      const res = await fetch(`${apiBase}/decrets/embeddings`, { method: "POST" });
      const d = (await res.json().catch(() => ({}))) as { enqueued?: number; done?: number; error?: string };
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      toastSuccess(d.enqueued ? `${d.enqueued} embeddings encuats` : `${d.done ?? 0} embeddings generats`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error generant embeddings");
    } finally {
      setEnviant(null);
    }
  }

  if (isLoading || !p) {
    return <div className="h-[200px] rounded-card border border-border bg-surface animate-pulse" aria-busy="true" />;
  }

  const analitzables = Math.max(0, p.total - p.senseText);
  const pendents = p.perEstat.SENSE + p.perEstat.ERROR;
  const enCua = p.perEstat.PENDENT + p.perEstat.PROCESSANT;
  const pct = analitzables ? (p.perEstat.COMPLETAT / analitzables) * 100 : 0;

  return (
    <SeccioCard
      titol="Anàlisi IA dels decrets"
      icon={<BrainCircuit size={13} />}
      dreta={
        p.configurat ? (
          <span className="inline-flex items-center gap-4 text-[11px] font-medium text-text-secondary min-w-0 truncate">
            <Cpu size={11} aria-hidden />
            {p.proveidor === "runpod" ? "RunPod" : "Proveïdor general"} · {p.model}
          </span>
        ) : undefined
      }
    >
      {!p.configurat ? (
        <div role="alert" className="flex items-start gap-10 rounded-card border border-amber-200 bg-amber-50 p-12 text-[12px] text-amber-900">
          <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-[1px]" aria-hidden />
          <div>
            <p className="font-semibold">El model d&apos;IA no està configurat</p>
            <p className="mt-2">
              Cal desplegar el worker <code className="font-mono">runpod/decrets-llm</code> i definir <code className="font-mono">RUNPOD_DECRETS_API_KEY</code> (o <code className="font-mono">RUNPOD_API_KEY</code>) i{" "}
              <code className="font-mono">RUNPOD_DECRETS_ENDPOINT_ID</code> (o un proveïdor general). Els decrets es poden importar igualment i s&apos;analitzaran quan hi hagi model.
            </p>
          </div>
        </div>
      ) : (
        <>
        {p.proveidor === "reserva" && p.motiuSenseRunpod && (
          <div role="status" className="flex items-start gap-10 rounded-card border border-amber-200 bg-amber-50 p-12 mb-12 text-[12px] text-amber-900">
            <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-[1px]" aria-hidden />
            <div>
              <p className="font-semibold">No s&apos;està fent servir RunPod: s&apos;usa el proveïdor general</p>
              <p className="mt-2">{p.motiuSenseRunpod}. Després de corregir-ho, reinicia el contenidor de Clio (o tria un altre model a Configuració → Model d&apos;IA).</p>
            </div>
          </div>
        )}
        <p className="text-[12px] text-text-secondary mb-12">
          Cada decret es llegeix sencer: categoria, imports, beneficiaris, fets, alertes (fraccionament, urgència…), rellevància i preguntes de
          fiscalització. Els decrets nous s&apos;analitzen sols en importar-los.
          {p.proveidor === "runpod" && " Si la GPU estava aturada, els primers resultats triguen 1-3 minuts a arribar."}
        </p>
        </>
      )}

      {p.total > 0 && (
        <div className="space-y-10 mt-12">
          <div className="flex items-baseline gap-8">
            <span className="text-[22px] font-bold tabular-nums">{Math.round(pct)}%</span>
            <span className="text-[12px] text-text-secondary tabular-nums">
              {p.perEstat.COMPLETAT.toLocaleString("ca-ES")} de {analitzables.toLocaleString("ca-ES")} decrets analitzats
            </span>
            {enCua > 0 && <Loader2 size={13} className="animate-spin text-brand ml-auto" aria-label="Analitzant" />}
          </div>
          <BarraProgres value={pct} label="Decrets analitzats" barCls="bg-emerald-600" />
          <dl className="grid grid-cols-2 sm:grid-cols-5 gap-8 text-[12px]">
            {[
              { k: "Analitzats", v: p.perEstat.COMPLETAT, cls: "text-emerald-700" },
              { k: "Analitzant-se", v: p.perEstat.PROCESSANT, cls: "text-brand" },
              { k: "A la cua", v: p.perEstat.PENDENT, cls: "text-sky-700" },
              { k: "Sense analitzar", v: p.perEstat.SENSE, cls: "text-text-primary" },
              { k: "Amb error", v: p.perEstat.ERROR, cls: "text-red-700" },
            ].map((x) => (
              <div key={x.k} className="rounded-[8px] border border-border px-10 py-6">
                <dt className="text-[10px] uppercase tracking-wide text-text-tertiary">{x.k}</dt>
                <dd className={`text-[16px] font-bold tabular-nums ${x.cls}`}>{x.v.toLocaleString("ca-ES")}</dd>
              </div>
            ))}
          </dl>
          {p.senseText > 0 && (
            <p className="text-[11px] text-text-tertiary">{p.senseText} decrets no tenen text (PDF escanejat sense OCR) i no es poden analitzar.</p>
          )}
          {enCua > 0 && (
            <p className="text-[11px] text-text-tertiary">Fins a {p.concurrencia} decrets alhora. Pots tancar aquesta pàgina: l&apos;anàlisi continua al servidor.</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-8 mt-14 pt-12 border-t border-border">
        <ActionButton size="sm" onClick={() => void encua("pendents")} loading={enviant === "pendents"} disabled={!p.configurat || !pendents || !!enviant}>
          <Sparkles size={13} aria-hidden /> Analitza pendents{pendents ? ` (${pendents})` : ""}
        </ActionButton>
        {!confirmaTot ? (
          <ActionButton size="sm" variant="secondary" onClick={() => setConfirmaTot(true)} disabled={!p.configurat || !p.total || !!enviant}>
            <RefreshCw size={13} aria-hidden /> Reanalitza tot
          </ActionButton>
        ) : (
          <span className="inline-flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
            Tornar a analitzar {analitzables} decrets?
            <ActionButton size="sm" variant="danger" onClick={() => void encua("tot")} loading={enviant === "tot"}>Sí, reanalitza</ActionButton>
            <ActionButton size="sm" variant="ghost" onClick={() => setConfirmaTot(false)}>Cancel·la</ActionButton>
          </span>
        )}
        <ActionButton size="sm" variant="ghost" onClick={() => void embeddings()} loading={enviant === "emb"} disabled={!!enviant} className="sm:ml-auto">
          <BrainCircuit size={13} aria-hidden /> Embeddings pendents
        </ActionButton>
      </div>

      {p.errors.length > 0 && (
        <details className="mt-12 text-[12px]">
          <summary className="cursor-pointer text-red-700 font-medium">Darrers errors</summary>
          <ul className="mt-6 space-y-4 text-text-secondary">
            {p.errors.map((e) => (
              <li key={e.id} className="min-w-0">
                <span className="font-medium text-text-primary">{e.titol}</span> — {e.iaError}
              </li>
            ))}
          </ul>
        </details>
      )}
    </SeccioCard>
  );
}
