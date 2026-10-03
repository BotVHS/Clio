"use client";

/**
 * Fitxa personal d'un regidor/a (Plens → Grups municipals → regidor).
 *
 * Arquitectura de la informació: capçalera amb la identitat i, a sota, una
 * barra de pestanyes enganxosa (Resum, Activitat, Vots, Debat, Compromisos i
 * fets, Personalitat IA, Documents). La pestanya activa es reflecteix al hash
 * de l'URL (#vots) perquè es pugui compartir i tornar enrere.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, BrainCircuit, FileDown, FileText, Gavel, LayoutDashboard, MessagesSquare, Paperclip, Scale, Sparkles, UserX } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { PlensApiError } from "../usePlens";
import { Capcalera } from "./Capcalera";
import { DialegAdjunta, SeccioDocuments } from "./Documents";
import { SeccioFets } from "./Fets";
import { SeccioPersonalitat } from "./Personalitat";
import { SeccioResum, type PestanyaFitxa } from "./Resum";
import { SeccioActivitat } from "./Activitat";
import { SeccioDebat, SeccioVots } from "./VotsDebat";
import { ErrorCarrega, FitxaRefsProvider, useConstruirRefs, useFitxa } from "./comu";

const PESTANYES: Array<{ id: PestanyaFitxa; label: string; icon: typeof Gavel }> = [
  { id: "resum", label: "Resum", icon: LayoutDashboard },
  { id: "activitat", label: "Activitat", icon: BarChart3 },
  { id: "vots", label: "Vots", icon: Scale },
  { id: "debat", label: "Debat", icon: MessagesSquare },
  { id: "fets", label: "Compromisos i fets", icon: Gavel },
  { id: "personalitat", label: "Personalitat IA", icon: BrainCircuit },
  { id: "documents", label: "Documents", icon: FileText },
];

function Esquelet() {
  return (
    <div className="space-y-12" aria-busy="true" aria-label="Carregant la fitxa">
      <div className="h-[20px] w-[140px] rounded bg-slate-200/70 animate-pulse motion-reduce:animate-none" />
      <div className="bg-surface border border-border rounded-card p-20 flex gap-16 animate-pulse motion-reduce:animate-none">
        <div className="w-[72px] h-[72px] rounded-full bg-slate-100" />
        <div className="flex-1 space-y-8">
          <div className="h-[22px] w-[50%] rounded bg-slate-100" />
          <div className="h-[12px] w-[30%] rounded bg-slate-100" />
          <div className="h-[22px] w-[60%] rounded bg-slate-100" />
        </div>
      </div>
      <div className="h-[40px] rounded-[10px] bg-slate-200/60 animate-pulse motion-reduce:animate-none" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-8">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-[84px] bg-surface border border-border rounded-card animate-pulse motion-reduce:animate-none" />
        ))}
      </div>
      <p className="text-[12px] text-text-tertiary">Calculant les dades de tots els plens…</p>
    </div>
  );
}

/** Descarrega la fitxa en PDF (es genera al servidor; inclou la personalitat només si es pot veure). */
function BotoFitxaPdf({ regidorId }: { regidorId: string }) {
  const { apiBase } = useMunicipi();
  const { error: toastError } = useToast();
  const [generant, setGenerant] = useState(false);

  async function descarrega() {
    setGenerant(true);
    try {
      const res = await fetch(`${apiBase}/plens/regidors/${encodeURIComponent(regidorId)}/informe`);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Error ${res.status}`);
      const blob = await res.blob();
      const nom = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nom ? decodeURIComponent(nom) : "fitxa-regidor.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut generar la fitxa en PDF");
    } finally {
      setGenerant(false);
    }
  }

  return (
    <ActionButton variant="secondary" size="bar" onClick={descarrega} loading={generant}>
      {!generant && <FileDown size={14} aria-hidden />} {generant ? "Generant el PDF..." : "Descarrega PDF"}
    </ActionButton>
  );
}

export function FitxaRegidorApp({ id }: { id: string }) {
  const { basePath } = useMunicipi();
  const q = useFitxa(id);
  const refs = useConstruirRefs(q.data, basePath, id);
  const [pestanya, setPestanya] = useState<PestanyaFitxa>("resum");
  const [adjuntant, setAdjuntant] = useState(false);

  const visibles = PESTANYES.filter((p) => p.id !== "personalitat" || q.data?.permisos.potVeurePerfil);

  // Hash ↔ pestanya
  useEffect(() => {
    const llegeix = () => {
      const h = window.location.hash.replace("#", "") as PestanyaFitxa;
      if (PESTANYES.some((p) => p.id === h)) setPestanya(h);
    };
    llegeix();
    window.addEventListener("hashchange", llegeix);
    return () => window.removeEventListener("hashchange", llegeix);
  }, []);
  const ves = useCallback((p: PestanyaFitxa) => {
    setPestanya(p);
    window.history.replaceState(null, "", `#${p}`);
    document.getElementById("fitxa-pestanyes")?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, []);

  if (q.isLoading) return <Esquelet />;
  if (q.isError || !q.data) {
    if (q.error instanceof PlensApiError && q.error.status === 404) {
      return (
        <EmptyState
          className="border border-border rounded-card bg-surface"
          icon={<UserX size={20} />}
          title="Aquest regidor/a no existeix"
          text="Potser s'ha esborrat del consistori."
          action={
            <Link
              href={`${basePath}/plens/grups`}
              className="inline-flex items-center h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary shadow-sm hover:bg-slate-50"
            >
              Torna als grups municipals
            </Link>
          }
        />
      );
    }
    return <ErrorCarrega error={q.error} onRetry={() => q.refetch()} loading={q.isFetching} titol="No s'ha pogut calcular la fitxa" />;
  }

  const { fitxa: f, regidor: r, permisos } = q.data;
  const actiu = visibles.some((p) => p.id === pestanya) ? pestanya : "resum";

  const accions = (
    <>
      <BotoFitxaPdf regidorId={r.id} />
      {permisos.admin && (
        <ActionButton variant="secondary" size="bar" onClick={() => setAdjuntant(true)}>
          <Paperclip size={14} aria-hidden /> Adjunta documents
        </ActionButton>
      )}
      {permisos.potAnalitzar && (
        <ActionButton size="bar" onClick={() => ves("personalitat")}>
          <Sparkles size={14} aria-hidden /> Anàlisi de personalitat
        </ActionButton>
      )}
    </>
  );

  return (
    <FitxaRefsProvider value={refs}>
      <div className="space-y-12">
        <Capcalera regidor={r} fitxa={f} accions={accions} />

        <nav id="fitxa-pestanyes" aria-label="Seccions de la fitxa" className="sticky top-0 z-20 -mx-16 px-16 sm:mx-0 sm:px-0 py-6 bg-background scroll-mt-0">
          <div role="tablist" className="flex gap-2 p-3 rounded-[10px] bg-slate-200/60 border border-border overflow-x-auto hide-scrollbar">
            {visibles.map(({ id: pid, label, icon: Icon }) => {
              const on = actiu === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  role="tab"
                  id={`tab-${pid}`}
                  aria-selected={on}
                  aria-controls={`panell-${pid}`}
                  onClick={() => ves(pid)}
                  className={`inline-flex items-center gap-6 h-[34px] px-12 rounded-[7px] text-[12px] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    on ? "bg-surface text-text-primary font-semibold shadow-card" : "font-medium text-text-secondary hover:text-text-primary hover:bg-white/60"
                  }`}
                >
                  <Icon size={13} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                  {label}
                </button>
              );
            })}
          </div>
        </nav>

        <div role="tabpanel" id={`panell-${actiu}`} aria-labelledby={`tab-${actiu}`} className="min-w-0">
          {actiu === "resum" && <SeccioResum f={f} onVes={ves} potVeurePerfil={permisos.potVeurePerfil} />}
          {actiu === "activitat" && <SeccioActivitat f={f} />}
          {actiu === "vots" && <SeccioVots f={f} />}
          {actiu === "debat" && <SeccioDebat f={f} />}
          {actiu === "fets" && <SeccioFets f={f} />}
          {actiu === "personalitat" && permisos.potVeurePerfil && <SeccioPersonalitat regidorId={r.id} nom={r.nom} />}
          {actiu === "documents" && <SeccioDocuments regidorId={r.id} onAfegir={() => setAdjuntant(true)} />}
        </div>

        <p className="text-[11px] text-text-tertiary">
          Dades calculades {new Date(f.generatAt).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" })} a partir de {f.activitat.plensTotals} plens transcrits
          {f.qualitat.plensAmbAnalisi ? ` (${f.qualitat.plensAmbAnalisi} amb anàlisi IA)` : ""}.
        </p>
      </div>
      {permisos.admin && <DialegAdjunta regidorId={r.id} nom={r.nom} open={adjuntant} onClose={() => setAdjuntant(false)} />}
    </FitxaRefsProvider>
  );
}
