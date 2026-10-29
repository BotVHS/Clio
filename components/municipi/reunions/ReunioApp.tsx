"use client";

/**
 * Espai de treball d'una reunió: capçalera amb les tres fases i l'acció
 * principal contextual, franja de les feines de fons (transcripció i informes,
 * amb sondeig cada 3 s mentre n'hi ha) i sis pestanyes a l'URL
 * (?vista=fitxa|recursos|analisi|reunio|parlants|conclusions, ?versio=, ?t=).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AudioLines,
  ClipboardCheck,
  ClipboardList,
  FileSearch,
  FolderOpen,
  RotateCcw,
  Sparkles,
  Upload,
  UserCheck,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { Segmentat } from "@/components/municipi/preparacio/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import type { EstatGeneracio, EstatGravacio } from "@/lib/municipi-reunions";
import type { RefFontReunio } from "@/lib/municipi-reunions-ia";
import { ReunioApiError, errorText, generacioActiva, gravacioActiva, reunioKey, useReunio } from "./useReunions";
import { CapcaleraReunio, type AccioPrincipal } from "./CapcaleraReunio";
import { AccesDialog } from "./AccesDialog";
import { FitxaReunio } from "./FitxaReunio";
import { RecursosPanel } from "./RecursosPanel";
import { InformePanel, useLlancador } from "./InformePanel";
import { ReunioVista } from "./ReunioVista";
import { TranscriureDialog } from "./TranscriureDialog";
import { ParlantsBlocs } from "./visor/ParlantsBlocs";
import { transcripcioReunioKey } from "./visor/useTranscripcioReunio";
import { ProgresGeneracio, ProgresTranscripcio, diesFins } from "./ui";

const VISTES = ["fitxa", "recursos", "analisi", "reunio", "parlants", "conclusions"] as const;
type Vista = (typeof VISTES)[number];

export function ReunioApp({ id }: { id: string }) {
  const { slug, basePath, can } = useMunicipi();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const toast = useToast();
  const qc = useQueryClient();

  const q = useReunio(id);
  const r = q.data;
  const potEditar = !!r?.potEditar && can("reunions", "EDIT");
  const [acces, setAcces] = useState(false);
  const [transcriure, setTranscriure] = useState(false);

  const previa = useLlancador(id, "PREVIA");
  const conclusions = useLlancador(id, "CONCLUSIONS");

  const versioId = params.get("versio");
  const tParam = params.get("t");
  const tInicial = tParam != null && /^\d+(\.\d+)?$/.test(tParam) ? Number(tParam) : null;
  const demanada = params.get("vista") as Vista | null;
  const vistaPerDefecte: Vista = !r
    ? "fitxa"
    : r.conclusions.at
      ? "conclusions"
      : r.gravacio && r.gravacio.estat !== "SENSE_AUDIO"
        ? "reunio"
        : r.analisi.at
          ? "analisi"
          : "fitxa";
  const vista: Vista = demanada && (VISTES as readonly string[]).includes(demanada) ? demanada : tInicial != null ? "reunio" : vistaPerDefecte;

  const canviaParams = useCallback(
    (canvis: Record<string, string | null>) => {
      const sp = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(canvis)) {
        if (v) sp.set(k, v);
        else sp.delete(k);
      }
      const qs = sp.toString();
      router.replace(`${pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
    },
    [params, pathname, router]
  );
  const canviaVista = useCallback((v: string) => canviaParams({ vista: v, versio: null, t: v === "reunio" ? params.get("t") : null }), [canviaParams, params]);

  // ── Avisos en acabar les feines de fons ──
  const anterior = useRef<{ a: EstatGeneracio | null; c: EstatGeneracio | null; g: EstatGravacio | null } | null>(null);
  useEffect(() => {
    if (!r) return;
    const ara = { a: r.analisi.estat, c: r.conclusions.estat, g: r.gravacio?.estat ?? null };
    const abans = anterior.current;
    anterior.current = ara;
    if (!abans) return;
    if (generacioActiva(abans.a) && !generacioActiva(ara.a)) {
      void qc.invalidateQueries({ queryKey: reunioKey(slug, "informe", id, "PREVIA") });
      if (ara.a === "COMPLETAT") {
        toast.success("L'anàlisi prèvia és llesta", { action: { label: "Obre-la", onClick: () => canviaParams({ vista: "analisi", versio: null }) } });
        if (vista === "analisi" && versioId) canviaParams({ versio: null });
      } else toast.error("No s'ha pogut generar l'anàlisi prèvia");
    }
    if (generacioActiva(abans.c) && !generacioActiva(ara.c)) {
      void qc.invalidateQueries({ queryKey: reunioKey(slug, "informe", id, "CONCLUSIONS") });
      if (ara.c === "COMPLETAT") {
        toast.success("Les conclusions són llestes", { action: { label: "Obre-les", onClick: () => canviaParams({ vista: "conclusions", versio: null }) } });
        if (vista === "conclusions" && versioId) canviaParams({ versio: null });
      } else toast.error("No s'han pogut generar les conclusions");
    }
    if (gravacioActiva(abans.g) && !gravacioActiva(ara.g)) {
      void qc.invalidateQueries({ queryKey: transcripcioReunioKey(slug, id) });
      if (ara.g === "COMPLETAT") toast.success("La transcripció és llesta", { action: { label: "Obre-la", onClick: () => canviaParams({ vista: "reunio" }) } });
      else if (ara.g === "ERROR") toast.error("No s'ha pogut transcriure la reunió");
    }
  }, [r, qc, slug, id, toast, canviaParams, vista, versioId]);

  const refresca = useCallback(() => {
    void q.refetch();
    void qc.invalidateQueries({ queryKey: reunioKey(slug, "llista") });
  }, [q, qc, slug]);

  const hrefFont = useCallback(
    (f: RefFontReunio): string | null => {
      if (!f.id) return f.tipus === "WEB" && f.url && /^https?:\/\//i.test(f.url) ? f.url : null;
      const e = encodeURIComponent(f.id);
      switch (f.tipus) {
        case "PLE":
        case "INTERVENCIO":
          return `${basePath}/plens/${e}${f.inici != null ? `?t=${Math.floor(f.inici)}` : ""}`;
        case "DECRET":
          return `${basePath}/decrets/${e}`;
        case "REUNIO":
          return `${basePath}/reunions/${e}`;
        case "PREPARACIO":
          return `${basePath}/preparacio/${e}`;
        case "FITXA_REGIDOR":
        case "PERFIL":
          return `${basePath}/plens/regidors/${e}`;
        case "CONEIXEMENT":
          return `${basePath}/coneixement/textos/${e}`;
        default:
          return null;
      }
    },
    [basePath]
  );

  const onSeek = useCallback((s: number) => canviaParams({ vista: "reunio", versio: null, t: String(Math.max(0, Math.floor(s))) }), [canviaParams]);

  // ── Acció principal contextual ──
  const accio = useMemo<AccioPrincipal | null>(() => {
    if (!r || !potEditar) return null;
    const g = r.gravacio;
    const feinaIA = generacioActiva(r.analisi.estat) || generacioActiva(r.conclusions.estat);
    if (g && gravacioActiva(g.estat)) {
      return { label: "Transcrivint…", icon: <AudioLines size={14} aria-hidden />, onClick: () => canviaVista("reunio"), variant: "secondary", title: "La reunió s'està transcrivint" };
    }
    if (feinaIA) {
      return {
        label: "Generant…",
        icon: <Sparkles size={14} aria-hidden />,
        onClick: () => {},
        disabled: true,
        title: "Hi ha un informe generant-se: espera que acabi",
      };
    }
    const passada = (diesFins(r.dataInici) ?? 1) < 0 || ["CELEBRADA", "TANCADA"].includes(r.estat);
    const teAudio = !!g && g.estat !== "SENSE_AUDIO" && g.fitxers.length > 0;
    const teActa = r.recursos.some((x) => x.fase === "RESULTAT");
    if (!r.analisi.at && !passada && !teAudio) {
      return { label: "Genera l'anàlisi prèvia", icon: <Sparkles size={14} aria-hidden />, onClick: previa.llanca, loading: previa.pending };
    }
    if (g?.estat === "PUJAT" && teAudio) return { label: "Transcriu", icon: <AudioLines size={14} aria-hidden />, onClick: () => setTranscriure(true) };
    if (passada && !teAudio && !teActa && !r.notesResultat?.trim()) {
      return { label: "Adjunta l'àudio o l'acta", icon: <Upload size={14} aria-hidden />, onClick: () => canviaVista("reunio") };
    }
    if (g?.estat === "COMPLETAT" && r.participants.length > 0 && r.grupsParlants.length === 0 && vista !== "parlants" && !r.conclusions.at) {
      return { label: "Identifica els parlants", icon: <UserCheck size={14} aria-hidden />, onClick: () => canviaVista("parlants"), variant: "secondary" };
    }
    if ((g?.estat === "COMPLETAT" || teActa || r.notesResultat?.trim()) && !r.conclusions.at) {
      return { label: "Genera les conclusions", icon: <Sparkles size={14} aria-hidden />, onClick: conclusions.llanca, loading: conclusions.pending };
    }
    if (r.conclusions.at) return { label: "Regenera les conclusions", icon: <RotateCcw size={14} aria-hidden />, onClick: conclusions.llanca, loading: conclusions.pending, variant: "secondary" };
    if (!r.analisi.at) return { label: "Genera l'anàlisi prèvia", icon: <Sparkles size={14} aria-hidden />, onClick: previa.llanca, loading: previa.pending };
    return null;
  }, [r, potEditar, previa, conclusions, canviaVista, vista]);

  // ── Estats de càrrega ──
  if (q.isLoading) return <Esquelet />;
  if (q.isError || !r) {
    const noTrobat = q.error instanceof ReunioApiError && (q.error.status === 404 || q.error.status === 403);
    return (
      <div className="max-w-3xl">
        <div className="rounded-card border border-border bg-surface shadow-card">
          <EmptyState
            icon={noTrobat ? <FileSearch size={20} /> : <AlertCircle size={20} />}
            title={noTrobat ? "No s'ha trobat la reunió" : "No s'ha pogut carregar la reunió"}
            text={noTrobat ? "Potser s'ha eliminat, l'enllaç no és correcte o no hi tens accés." : errorText(q.error)}
            action={
              <div className="flex flex-wrap justify-center gap-8">
                <Link
                  href={`${basePath}/reunions`}
                  className="inline-flex items-center h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:bg-slate-50"
                >
                  Torna a la llista
                </Link>
                {!noTrobat && (
                  <ActionButton onClick={() => q.refetch()}>
                    <RotateCcw size={14} aria-hidden /> Torna-ho a provar
                  </ActionButton>
                )}
              </div>
            }
          />
        </div>
      </div>
    );
  }

  const nRecursosIA = r.recursos.filter((x) => x.incloure).length;
  const g = r.gravacio;
  const transcrivint = !!g && gravacioActiva(g.estat);
  const tabId = (v: Vista) => `reunio-tab-${v}`;

  return (
    <div className="max-w-6xl space-y-16">
      <CapcaleraReunio r={r} potEditar={potEditar} onVista={canviaVista} accio={accio} onAcces={() => setAcces(true)} />

      {/* Franja de la feina en curs més prioritària (la gran és a la pestanya corresponent) */}
      <div className="space-y-8 empty:hidden">
        {vista !== "reunio" && <ProgresTranscripcio r={r} onObre={() => canviaVista("reunio")} />}
        {vista !== "conclusions" && !transcrivint && (
          <ProgresGeneracio tipus="CONCLUSIONS" enCurs={generacioActiva(r.conclusions.estat)} fase={r.conclusions.fase} error={null} teVersions={false} compacte />
        )}
        {vista !== "analisi" && !transcrivint && !generacioActiva(r.conclusions.estat) && (
          <ProgresGeneracio tipus="PREVIA" enCurs={generacioActiva(r.analisi.estat)} fase={r.analisi.fase} error={null} teVersions={false} compacte />
        )}
      </div>

      {!potEditar && <p className="text-[12px] text-text-secondary">El teu rol només permet consultar aquesta reunió.</p>}

      <Segmentat<Vista>
        label="Seccions de la reunió"
        idPrefix="reunio"
        valor={vista}
        onChange={(v) => canviaVista(v)}
        opcions={[
          { id: "fitxa", label: "Fitxa", icon: ClipboardList },
          { id: "recursos", label: "Recursos", icon: FolderOpen, n: nRecursosIA || undefined },
          { id: "analisi", label: "Anàlisi prèvia", icon: Sparkles, punt: generacioActiva(r.analisi.estat) },
          { id: "reunio", label: "Reunió", icon: AudioLines, punt: transcrivint },
          { id: "parlants", label: "Parlants i blocs", icon: UserCheck, n: g?.estat === "COMPLETAT" && g.numParlants ? g.numParlants : undefined },
          { id: "conclusions", label: "Conclusions", icon: ClipboardCheck, punt: generacioActiva(r.conclusions.estat) },
        ]}
      />

      <div role="tabpanel" id={`reunio-panell-${vista}`} aria-labelledby={tabId(vista)}>
        {vista === "fitxa" && <FitxaReunio r={r} potEditar={potEditar} />}
        {vista === "recursos" && <RecursosPanel r={r} potEditar={potEditar} />}
        {vista === "analisi" && (
          <InformePanel
            r={r}
            tipus="PREVIA"
            potEditar={potEditar}
            versioId={versioId}
            onVersio={(v) => canviaParams({ versio: v })}
            llancador={previa}
            onSeek={onSeek}
            hrefFont={hrefFont}
            onVista={canviaVista}
          />
        )}
        {vista === "reunio" && <ReunioVista r={r} slug={slug} potEditar={potEditar} tInicial={tInicial} onCanvi={refresca} onTranscriu={() => setTranscriure(true)} />}
        {vista === "parlants" &&
          (g?.estat === "COMPLETAT" || r.participants.length > 0 ? (
            <ParlantsBlocs slug={slug} reunioId={r.id} participants={r.participants} grups={r.grupsParlants} potEditar={potEditar} onCanvi={refresca} gravacio={g} dataReunio={r.dataInici} />
          ) : (
            <div className="rounded-card border border-border bg-surface shadow-card">
              <EmptyState
                icon={<UserCheck size={20} />}
                title="Encara no hi ha parlants per identificar"
                text="Afegeix els participants a la fitxa i, quan l'àudio estigui transcrit, aquí podràs dir qui és cada veu i agrupar-los en blocs."
                action={
                  <ActionButton variant="secondary" onClick={() => canviaVista(g && g.estat !== "SENSE_AUDIO" ? "reunio" : "fitxa")}>
                    {g && g.estat !== "SENSE_AUDIO" ? "Ves a la reunió" : "Ves a la fitxa"}
                  </ActionButton>
                }
              />
            </div>
          ))}
        {vista === "conclusions" && (
          <InformePanel
            r={r}
            tipus="CONCLUSIONS"
            potEditar={potEditar}
            versioId={versioId}
            onVersio={(v) => canviaParams({ versio: v })}
            llancador={conclusions}
            onSeek={onSeek}
            hrefFont={hrefFont}
            onVista={canviaVista}
          />
        )}
      </div>

      <AccesDialog reunioId={r.id} open={acces} onClose={() => setAcces(false)} />
      {potEditar && <TranscriureDialog r={r} open={transcriure} onClose={() => setTranscriure(false)} onLlancada={() => { refresca(); canviaVista("reunio"); }} />}
      {previa.dialeg}
      {conclusions.dialeg}
    </div>
  );
}

function Esquelet() {
  return (
    <div className="max-w-6xl space-y-16" aria-busy="true" aria-label="Carregant la reunió">
      <Skeleton className="h-[20px] w-[180px]" />
      <div className="rounded-card border border-border bg-surface shadow-card p-16 space-y-12">
        <Skeleton className="h-[18px] w-[220px] rounded-pill" />
        <Skeleton className="h-[26px] w-2/3" />
        <Skeleton className="h-[14px] w-1/2" />
        <div className="grid gap-8 sm:grid-cols-3">
          <Skeleton className="h-[52px] w-full rounded-card" />
          <Skeleton className="h-[52px] w-full rounded-card" />
          <Skeleton className="h-[52px] w-full rounded-card" />
        </div>
      </div>
      <Skeleton className="h-[40px] w-[min(100%,560px)]" />
      <div className="grid gap-16 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Skeleton className="h-[240px] w-full rounded-card" />
        <Skeleton className="h-[240px] w-full rounded-card" />
      </div>
    </div>
  );
}
