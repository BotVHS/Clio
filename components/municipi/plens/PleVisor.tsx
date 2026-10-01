"use client";

/**
 * Visor de la transcripció d'un ple: reproductor de YouTube sincronitzat,
 * torns de paraula per parlant, cerca amb ressaltat, panell de parlants
 * (reanomenar, filtrar, temps de paraula), exportació i enllaç de l'àudio.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowLeft, Ban, Check, ChevronDown, ChevronUp, Clock, Copy, Cpu, Download, FileText,
  Languages, Link2, Loader2, Pencil, RefreshCw, RotateCcw, Subtitles, Users, Video, VideoOff, X, Youtube,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState, IconButton, SearchInput, controlCls } from "@/components/municipi/tauler/ui";
import {
  PLE_ENLLAC_HORES,
  PLE_ESTAT_LABEL,
  agruparTorns,
  esEstatActiu,
  formatTemps,
  nomParlant,
  parlantsDe,
  transcripcioASrt,
  transcripcioATxt,
  youtubeCanonicalUrl,
  type PleDetall,
  type PleTorn,
} from "@/lib/municipi-plens";
import { PlensApiError, usePleDetall, usePlensMutacions } from "./usePlens";
import {
  AvatarParlant, BarraProgres, EstatBadge, Miniatura, colorParlant, copiaText, descarregaText, estatBarCls,
  formatData, formatMida, nomFitxer, tempsRelatiu,
} from "./ui";
import { YoutubePlayer, type YoutubePlayerHandle } from "./YoutubePlayer";

export function PleVisor({ id }: { id: string }) {
  const { basePath } = useMunicipi();
  const { data: ple, isLoading, isError, error, refetch, isFetching } = usePleDetall(id);

  if (isLoading) return <VisorSkeleton />;

  if (isError || !ple) {
    const noTrobat = error instanceof PlensApiError && error.status === 404;
    return (
      <div className="max-w-6xl space-y-16">
        <TornaEnllac href={`${basePath}/plens`} />
        <EmptyState
          className="border border-border rounded-card bg-surface"
          icon={<AlertTriangle size={20} className={noTrobat ? "" : "text-red-500"} />}
          title={noTrobat ? "No s'ha trobat aquest ple" : "No s'ha pogut carregar el ple"}
          text={noTrobat ? "Potser s'ha eliminat. Torna a la llista per veure els plens disponibles." : error instanceof Error ? error.message : undefined}
          action={
            !noTrobat ? (
              <ActionButton variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
                <RotateCcw size={13} /> Torna-ho a provar
              </ActionButton>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="max-w-6xl space-y-16">
      <TornaEnllac href={`${basePath}/plens`} />
      <Capcalera ple={ple} />
      {esEstatActiu(ple.estat) ? (
        <ProcessantPanel ple={ple} />
      ) : ple.estat === "ERROR" || ple.estat === "CANCELLAT" ? (
        <ErrorPanel ple={ple} />
      ) : ple.transcripcio && ple.transcripcio.segments.length > 0 ? (
        <Transcripcio ple={ple} />
      ) : (
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<FileText size={20} />}
          title="La transcripció és buida"
          text="El vídeo s'ha processat però no s'hi ha detectat veu. Comprova que el vídeo tingui so."
        />
      )}
    </div>
  );
}

function TornaEnllac({ href }: { href: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-6 h-[32px] -ml-6 px-6 rounded-small text-[13px] font-medium text-text-secondary hover:text-text-primary hover:bg-surface">
      <ArrowLeft size={14} aria-hidden /> Tots els plens
    </Link>
  );
}

function VisorSkeleton() {
  return (
    <div className="max-w-6xl space-y-16" aria-busy="true" aria-label="Carregant el ple">
      <div className="h-[20px] w-[120px] bg-border rounded animate-pulse" />
      <div className="h-[96px] bg-surface border border-border rounded-card animate-pulse" />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-16">
        <div className="h-[420px] bg-surface border border-border rounded-card animate-pulse" />
        <div className="h-[220px] bg-surface border border-border rounded-card animate-pulse" />
      </div>
    </div>
  );
}

// ─── Capçalera ───────────────────────────────────────────────────────────────

function Capcalera({ ple }: { ple: PleDetall }) {
  const { can } = useMunicipi();
  const { success: toastOk, error: toastError } = useToast();
  const { editar } = usePlensMutacions();
  const potEditar = can("plens", "EDIT");
  const [editant, setEditant] = useState(false);
  const [titol, setTitol] = useState("");
  const [data, setData] = useState("");
  const titolVisible = ple.titol || `Vídeo ${ple.youtubeId}`;
  const t = ple.transcripcio;

  function obreEdicio() {
    setTitol(ple.titol ?? "");
    setData(ple.dataPle ? ple.dataPle.slice(0, 10) : "");
    setEditant(true);
  }

  async function desa() {
    const nouTitol = titol.trim();
    if (!nouTitol) return;
    try {
      await editar.mutateAsync({ id: ple.id, titol: nouTitol, dataPle: data || null });
      setEditant(false);
      toastOk("Canvis desats");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'han pogut desar els canvis");
    }
  }

  async function copiaTot() {
    if (!t) return;
    if (await copiaText(transcripcioATxt(t, ple.parlants))) toastOk("Transcripció copiada");
    else toastError("No s'ha pogut copiar");
  }

  const meta = [
    ple.canal,
    ple.dataPle ? formatData(ple.dataPle, { day: "numeric", month: "long", year: "numeric" }) : null,
    ple.duradaSegons ? formatTemps(ple.duradaSegons) : null,
  ].filter(Boolean) as string[];

  return (
    <header className="bg-surface border border-border rounded-card shadow-card p-14 sm:p-16">
      <div className="flex flex-col sm:flex-row gap-14">
        <Miniatura youtubeId={ple.youtubeId} src={ple.miniatura} className="hidden sm:block w-[160px] rounded-small self-start" />
        <div className="flex-1 min-w-0 space-y-8">
          <div className="flex flex-wrap items-center gap-6">
            <EstatBadge estat={ple.estat} />
            {t?.diaritzat && ple.numParlants != null && (
              <span className="inline-flex items-center gap-4 text-[11px] font-medium px-8 py-[2px] rounded-pill border border-border bg-background text-text-secondary">
                <Users size={11} aria-hidden /> {ple.numParlants} {ple.numParlants === 1 ? "parlant" : "parlants"}
              </span>
            )}
            {t?.idioma && (
              <span className="inline-flex items-center gap-4 text-[11px] font-medium px-8 py-[2px] rounded-pill border border-border bg-background text-text-secondary uppercase">
                <Languages size={11} aria-hidden /> {t.idioma}
              </span>
            )}
          </div>

          {editant ? (
            <form
              className="space-y-8"
              onSubmit={(e) => {
                e.preventDefault();
                desa();
              }}
              onKeyDown={(e) => e.key === "Escape" && setEditant(false)}
            >
              <label className="block">
                <span className="sr-only">Títol del ple</span>
                <input autoFocus value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={300} className={`${controlCls} text-[15px] font-semibold`} placeholder="Títol del ple" />
              </label>
              <div className="flex flex-wrap items-center gap-8">
                <label className="flex items-center gap-6 text-[12px] text-text-secondary">
                  Data del ple
                  <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${controlCls} w-auto h-[32px]`} />
                </label>
                <div className="flex gap-6 ml-auto">
                  <ActionButton variant="ghost" size="sm" onClick={() => setEditant(false)}>Cancel·la</ActionButton>
                  <ActionButton type="submit" size="sm" loading={editar.isPending} disabled={!titol.trim()}>
                    <Check size={13} aria-hidden /> Desa
                  </ActionButton>
                </div>
              </div>
            </form>
          ) : (
            <div className="flex items-start gap-6">
              <h2 className="text-[18px] sm:text-[20px] font-bold text-text-primary leading-tight break-words min-w-0">{titolVisible}</h2>
              {potEditar && (
                <IconButton label="Edita el títol i la data" onClick={obreEdicio} size={30} className="shrink-0 -mt-2">
                  <Pencil size={14} />
                </IconButton>
              )}
            </div>
          )}

          {!editant && meta.length > 0 && <p className="text-[12px] text-text-secondary">{meta.join(" · ")}</p>}

          <div className="flex flex-wrap items-center gap-6 pt-2">
            {t && t.segments.length > 0 && (
              <>
                <ActionButton size="sm" variant="secondary" onClick={() => descarregaText(nomFitxer(titolVisible, "txt"), transcripcioATxt(t, ple.parlants))}>
                  <FileText size={13} aria-hidden /> TXT
                </ActionButton>
                <ActionButton size="sm" variant="secondary" onClick={() => descarregaText(nomFitxer(titolVisible, "srt"), transcripcioASrt(t, ple.parlants), "application/x-subrip")}>
                  <Subtitles size={13} aria-hidden /> SRT
                </ActionButton>
                <ActionButton size="sm" variant="secondary" onClick={copiaTot}>
                  <Copy size={13} aria-hidden /> Copia-ho tot
                </ActionButton>
              </>
            )}
            <a
              href={ple.youtubeUrl || youtubeCanonicalUrl(ple.youtubeId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-5 h-[28px] px-10 rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background"
            >
              <Youtube size={13} aria-hidden /> Obre a YouTube
            </a>
          </div>
        </div>
      </div>
    </header>
  );
}

// ─── En procés ───────────────────────────────────────────────────────────────

const PASSOS = [
  { id: "DESCARREGANT", label: "Descàrrega", icon: Download },
  { id: "ENVIAT", label: "GPU", icon: Cpu },
  { id: "TRANSCRIVINT", label: "Transcripció", icon: Languages },
  { id: "COMPLETAT", label: "Fet", icon: Check },
] as const;

function ProcessantPanel({ ple }: { ple: PleDetall }) {
  const { can } = useMunicipi();
  const { success: toastOk, error: toastError } = useToast();
  const { accio } = usePlensMutacions();
  const actual = PASSOS.findIndex((p) => p.id === ple.estat); // -1 = a la cua
  const enCua = ple.estat === "PENDENT";

  async function cancella() {
    if (!window.confirm("Cancel·lar el processament d'aquest ple?")) return;
    try {
      await accio.mutateAsync({ id: ple.id, accio: "cancellar" });
      toastOk("Processament cancel·lat");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut cancel·lar");
    }
  }

  return (
    <section aria-labelledby="ple-proces-titol" className="bg-surface border border-border rounded-card shadow-card p-16 sm:p-24 space-y-20">
      <div className="flex flex-wrap items-start gap-12">
        <span className="w-[44px] h-[44px] rounded-card bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
          {enCua ? <Clock size={20} aria-hidden /> : <Loader2 size={20} className="animate-spin motion-reduce:animate-none" aria-hidden />}
        </span>
        <div className="flex-1 min-w-[200px]">
          <h3 id="ple-proces-titol" className="text-[16px] font-bold text-text-primary">
            {enCua ? "A la cua, esperant torn" : "S'està transcrivint el ple"}
          </h3>
          <p className="text-[13px] text-text-secondary mt-2" aria-live="polite">
            {ple.fase || PLE_ESTAT_LABEL[ple.estat]}
            {ple.iniciatAt && !enCua && <span className="text-text-tertiary"> · iniciat {tempsRelatiu(ple.iniciatAt)}</span>}
          </p>
        </div>
        {!enCua && <span className="text-[28px] font-bold tabular-nums text-text-primary leading-none">{Math.round(ple.progres)}%</span>}
      </div>

      <BarraProgres value={ple.progres} label="Progrés de la transcripció" barCls={estatBarCls(ple.estat)} height={10} indeterminate={enCua} />

      <ol className="grid grid-cols-4 gap-4" aria-label="Fases del processament">
        {PASSOS.map((p, i) => {
          const fet = actual > i;
          const ara = actual === i;
          return (
            <li key={p.id} className="flex flex-col items-center gap-6 text-center" aria-current={ara ? "step" : undefined}>
              <span className="relative flex items-center justify-center w-full">
                {i > 0 && <span className={`absolute right-1/2 mr-[18px] left-0 -ml-2 h-[2px] rounded-full ${actual >= i ? "bg-indigo-400" : "bg-slate-200"}`} aria-hidden />}
                {i < PASSOS.length - 1 && <span className={`absolute left-1/2 ml-[18px] right-0 -mr-2 h-[2px] rounded-full ${fet ? "bg-indigo-400" : "bg-slate-200"}`} aria-hidden />}
                <span
                  className={`relative w-[32px] h-[32px] rounded-full flex items-center justify-center border-2 transition-colors ${
                    fet ? "bg-indigo-500 border-indigo-500 text-white" : ara ? "bg-indigo-50 border-indigo-500 text-indigo-600" : "bg-surface border-slate-200 text-slate-400"
                  }`}
                >
                  {fet ? <Check size={15} aria-hidden /> : ara ? <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <p.icon size={14} aria-hidden />}
                </span>
              </span>
              <span className={`text-[11px] sm:text-[12px] ${ara ? "font-semibold text-indigo-700" : fet ? "text-text-primary" : "text-text-tertiary"}`}>
                {p.label}
                <span className="sr-only">{fet ? " (feta)" : ara ? " (en curs)" : " (pendent)"}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-8 pt-4 border-t border-border">
        <p className="text-[12px] text-text-tertiary flex-1 min-w-[200px] pt-10">
          Pots tancar aquesta pàgina: el processament continua al servidor i la transcripció apareixerà aquí quan estigui llesta.
        </p>
        {can("plens", "EDIT") && (
          <ActionButton variant="ghost" size="sm" onClick={cancella} loading={accio.isPending} className="mt-10">
            <Ban size={13} aria-hidden /> Cancel·la
          </ActionButton>
        )}
      </div>
    </section>
  );
}

function ErrorPanel({ ple }: { ple: PleDetall }) {
  const { can } = useMunicipi();
  const { success: toastOk, error: toastError } = useToast();
  const { accio } = usePlensMutacions();
  const cancellat = ple.estat === "CANCELLAT";

  async function reintenta() {
    try {
      await accio.mutateAsync({ id: ple.id, accio: "reintentar" });
      toastOk("Tornat a posar a la cua");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut reintentar");
    }
  }

  return (
    <section role="alert" className={`rounded-card border p-16 sm:p-20 ${cancellat ? "border-border bg-surface" : "border-red-200 bg-red-50/60"}`}>
      <div className="flex items-start gap-12">
        <span className={`w-[40px] h-[40px] rounded-card flex items-center justify-center shrink-0 ${cancellat ? "bg-slate-100 text-slate-500" : "bg-red-100 text-red-600"}`}>
          {cancellat ? <Ban size={18} aria-hidden /> : <AlertTriangle size={18} aria-hidden />}
        </span>
        <div className="flex-1 min-w-0 space-y-6">
          <h3 className={`text-[15px] font-bold ${cancellat ? "text-text-primary" : "text-red-800"}`}>
            {cancellat ? "S'ha cancel·lat el processament" : "No s'ha pogut transcriure aquest ple"}
          </h3>
          {ple.error && <p className="text-[13px] text-red-800/90 leading-relaxed break-words">{ple.error}</p>}
          {can("plens", "EDIT") ? (
            <ActionButton variant={cancellat ? "primary" : "secondary"} size="sm" onClick={reintenta} loading={accio.isPending} className="mt-4">
              <RotateCcw size={13} aria-hidden /> Torna-ho a provar
            </ActionButton>
          ) : (
            <p className="text-[12px] text-text-secondary">Demana a algú amb permís d&apos;edició que ho torni a provar.</p>
          )}
        </div>
      </div>
    </section>
  );
}

// ─── Transcripció ────────────────────────────────────────────────────────────

/** Plega accents i majúscules caràcter a caràcter (manté els índexs del text original). */
function plega(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const f = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    out += f.length === 1 ? f : c.toLowerCase().length === 1 ? c.toLowerCase() : c;
  }
  return out;
}

function trobaCoincidencies(text: string, q: string): number[] {
  if (!q) return [];
  const t = plega(text);
  const pos: number[] = [];
  let i = t.indexOf(q);
  while (i !== -1) {
    pos.push(i);
    i = t.indexOf(q, i + q.length);
  }
  return pos;
}

/** Últim torn que ha començat abans de `t` (cerca binària). */
function tornActual(torns: PleTorn[], t: number): number {
  let lo = 0;
  let hi = torns.length - 1;
  let res = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (torns[mid].start <= t + 0.25) {
      res = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (res >= 0 && t > torns[res].end + 3) return -1; // silenci entre torns
  return res;
}

function prefereixMenysMoviment(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function Transcripcio({ ple }: { ple: PleDetall }) {
  const t = ple.transcripcio!;
  const { can } = useMunicipi();
  const potEditar = can("plens", "EDIT");
  const playerRef = useRef<YoutubePlayerHandle>(null);
  const [temps, setTemps] = useState(0);
  const [reproduint, setReproduint] = useState(false);
  const [segueix, setSegueix] = useState(true);
  const [videoAmagat, setVideoAmagat] = useState(false);
  const [filtre, setFiltre] = useState<Set<string>>(new Set());
  const [cerca, setCerca] = useState("");
  const [matchActual, setMatchActual] = useState(0);

  const torns = useMemo(() => agruparTorns(t.segments), [t.segments]);
  const parlants = useMemo(() => parlantsDe(t.segments), [t.segments]);
  const q = plega(cerca.trim());

  const actiu = useMemo(() => tornActual(torns, temps), [torns, temps]);

  const visibles = useMemo(
    () => torns.map((torn, idx) => ({ torn, idx })).filter(({ torn }) => filtre.size === 0 || (torn.speaker != null && filtre.has(torn.speaker))),
    [torns, filtre],
  );

  // Coincidències de la cerca: per cada torn visible, l'índex global de la primera
  const { inicis, total } = useMemo(() => {
    const inicis = new Map<number, { base: number; pos: number[] }>();
    let total = 0;
    if (q.length >= 2) {
      for (const { torn, idx } of visibles) {
        const pos = trobaCoincidencies(torn.text, q);
        if (pos.length) {
          inicis.set(idx, { base: total, pos });
          total += pos.length;
        }
      }
    }
    return { inicis, total };
  }, [visibles, q]);

  useEffect(() => setMatchActual(0), [q, filtre]);

  // Desplaça fins a la coincidència activa
  useEffect(() => {
    if (!total) return;
    const el = document.getElementById(`ple-match-${matchActual}`);
    el?.scrollIntoView({ block: "center", behavior: prefereixMenysMoviment() ? "auto" : "smooth" });
  }, [matchActual, total]);

  // «Segueix el vídeo»: manté el torn que sona a la vista
  useEffect(() => {
    if (!segueix || !reproduint || actiu < 0) return;
    const el = document.getElementById(`ple-torn-${actiu}`);
    el?.scrollIntoView({ block: "center", behavior: prefereixMenysMoviment() ? "auto" : "smooth" });
  }, [actiu, segueix, reproduint]);

  const salta = useCallback((s: number) => {
    playerRef.current?.seek(s);
    setTemps(s);
  }, []);

  const mouMatch = (d: number) => {
    if (total) setMatchActual((m) => (m + d + total) % total);
  };

  const tornActiu = actiu >= 0 ? torns[actiu] : null;

  return (
    <div className="flex flex-col gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-20 lg:gap-y-12 lg:items-start">
      {/* Reproductor: enganxat a dalt a mòbil; columna dreta a escriptori */}
      <div className="sticky top-[52px] lg:top-[68px] z-20 lg:col-start-2 lg:row-start-1 -mx-16 sm:mx-0">
        <div className="bg-surface sm:rounded-card border-y sm:border border-border shadow-card-md overflow-hidden">
          <div className={videoAmagat ? "max-h-0 overflow-hidden" : ""}>
            <YoutubePlayer
              ref={playerRef}
              youtubeId={ple.youtubeId}
              title={`Vídeo del ple: ${ple.titol || ple.youtubeId}`}
              onTime={setTemps}
              onPlayingChange={setReproduint}
            />
          </div>
          <div className="flex items-center gap-8 px-10 py-6 min-h-[40px]">
            <span className="tabular-nums text-[12px] font-semibold text-text-primary">{formatTemps(temps)}</span>
            {tornActiu ? (
              <span className="flex items-center gap-5 min-w-0 text-[12px] text-text-secondary">
                <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${colorParlant(tornActiu.speaker).dot}`} aria-hidden />
                <span className="truncate">{nomParlant(tornActiu.speaker, ple.parlants)}</span>
              </span>
            ) : (
              <span className="text-[12px] text-text-tertiary truncate">{reproduint ? "" : "Prem una marca de temps per anar-hi"}</span>
            )}
            <label className="ml-auto flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none whitespace-nowrap">
              <input type="checkbox" checked={segueix} onChange={(e) => setSegueix(e.target.checked)} className="w-[14px] h-[14px] accent-[#0f4c81]" />
              Segueix el vídeo
            </label>
            <IconButton label={videoAmagat ? "Mostra el vídeo" : "Amaga el vídeo"} onClick={() => setVideoAmagat((v) => !v)} size={30} className="lg:hidden">
              {videoAmagat ? <Video size={15} /> : <VideoOff size={15} />}
            </IconButton>
          </div>
        </div>
      </div>

      {/* Panells laterals */}
      <div className="space-y-12 lg:col-start-2 lg:row-start-2 lg:self-start">
        {t.diaritzat && parlants.length > 0 && (
          <ParlantsPanel ple={ple} torns={torns} parlants={parlants} filtre={filtre} setFiltre={setFiltre} potEditar={potEditar} />
        )}
        {potEditar && <AudioPanel ple={ple} />}
      </div>

      {/* Torns */}
      <section aria-labelledby="ple-transcripcio-titol" className="lg:col-start-1 lg:row-start-1 lg:row-span-2 min-w-0 bg-surface border border-border rounded-card shadow-card">
        <div className="flex flex-wrap items-center gap-8 px-12 sm:px-16 py-10 border-b border-border">
          <h3 id="ple-transcripcio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">
            Transcripció <span className="tabular-nums font-semibold normal-case tracking-normal text-text-tertiary">· {torns.length} torns</span>
          </h3>
          <div className="flex items-center gap-4 w-full sm:w-auto">
            <SearchInput
              wrapperClassName="flex-1 sm:w-[240px]"
              value={cerca}
              onChange={(e) => setCerca(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  mouMatch(e.shiftKey ? -1 : 1);
                } else if (e.key === "Escape") setCerca("");
              }}
              placeholder="Cerca a la transcripció..."
              aria-label="Cerca a la transcripció"
              aria-describedby="ple-cerca-recompte"
            />
            {q.length >= 2 && (
              <>
                <span id="ple-cerca-recompte" className="text-[12px] tabular-nums text-text-secondary whitespace-nowrap min-w-[44px] text-center" aria-live="polite">
                  {total ? `${matchActual + 1} / ${total}` : "0"}
                </span>
                <IconButton label="Coincidència anterior" onClick={() => mouMatch(-1)} disabled={!total} size={30}>
                  <ChevronUp size={15} />
                </IconButton>
                <IconButton label="Coincidència següent" onClick={() => mouMatch(1)} disabled={!total} size={30}>
                  <ChevronDown size={15} />
                </IconButton>
              </>
            )}
          </div>
        </div>

        {filtre.size > 0 && (
          <div className="flex flex-wrap items-center gap-6 px-12 sm:px-16 py-8 bg-background border-b border-border text-[12px] text-text-secondary">
            Només:
            {Array.from(filtre).map((sp) => (
              <span key={sp} className={`inline-flex items-center gap-4 pl-8 pr-2 py-[1px] rounded-pill border text-[11px] font-semibold ${colorParlant(sp).chip}`}>
                {nomParlant(sp, ple.parlants)}
                <button
                  type="button"
                  aria-label={`Treu el filtre de ${nomParlant(sp, ple.parlants)}`}
                  className="w-[18px] h-[18px] inline-flex items-center justify-center rounded-full hover:bg-black/5"
                  onClick={() => setFiltre((f) => { const n = new Set(f); n.delete(sp); return n; })}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            <button type="button" className="ml-auto font-medium underline underline-offset-2 hover:text-text-primary" onClick={() => setFiltre(new Set())}>
              Mostra tothom
            </button>
          </div>
        )}

        {visibles.length === 0 ? (
          <EmptyState compact icon={<Users size={16} />} title="Cap torn per a aquest filtre" />
        ) : (
          <ol className="divide-y divide-border/70">
            {visibles.map(({ torn, idx }) => {
              const m = inicis.get(idx);
              return (
                <TornItem
                  key={idx}
                  idx={idx}
                  torn={torn}
                  nom={nomParlant(torn.speaker, ple.parlants)}
                  diaritzat={t.diaritzat}
                  actiu={idx === actiu}
                  q={q.length >= 2 ? q : ""}
                  matchBase={m?.base ?? -1}
                  matchPos={m?.pos}
                  matchActual={m && matchActual >= m.base && matchActual < m.base + m.pos.length ? matchActual : -1}
                  onSeek={salta}
                />
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

const TornItem = memo(function TornItem({
  idx,
  torn,
  nom,
  diaritzat,
  actiu,
  q,
  matchBase,
  matchPos,
  matchActual,
  onSeek,
}: {
  idx: number;
  torn: PleTorn;
  nom: string;
  diaritzat: boolean;
  actiu: boolean;
  q: string;
  matchBase: number;
  matchPos?: number[];
  matchActual: number;
  onSeek: (s: number) => void;
}) {
  return (
    <li
      id={`ple-torn-${idx}`}
      className={`relative flex gap-10 sm:gap-12 px-12 sm:px-16 py-12 scroll-mt-[300px] lg:scroll-mt-[90px] transition-colors ${actiu ? "bg-brand-light/60" : ""}`}
      aria-current={actiu ? "true" : undefined}
    >
      {actiu && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand" aria-hidden />}
      {diaritzat && <AvatarParlant speaker={torn.speaker} nom={nom} size={30} />}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 mb-3">
          {diaritzat && <span className={`text-[12px] font-semibold ${actiu ? "text-text-primary" : "text-text-primary/90"}`}>{nom}</span>}
          <button
            type="button"
            onClick={() => onSeek(torn.start)}
            className={`inline-flex items-center gap-3 h-[22px] px-6 -mx-2 rounded-[6px] text-[11px] font-semibold tabular-nums transition-colors ${
              actiu ? "bg-brand text-white" : `text-text-secondary hover:bg-background hover:text-brand`
            }`}
            aria-label={`Reprodueix des de ${formatTemps(torn.start)}`}
          >
            {formatTemps(torn.start)}
          </button>
        </div>
        <p className="text-[14px] leading-[1.65] text-text-primary break-words">
          <TextRessaltat text={torn.text} q={q} pos={matchPos} base={matchBase} actual={matchActual} />
        </p>
      </div>
    </li>
  );
});

function TextRessaltat({ text, q, pos, base, actual }: { text: string; q: string; pos?: number[]; base: number; actual: number }) {
  if (!q || !pos || pos.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  pos.forEach((p, i) => {
    if (p > cursor) parts.push(text.slice(cursor, p));
    const g = base + i;
    parts.push(
      <mark
        key={g}
        id={`ple-match-${g}`}
        className={`rounded-[3px] px-[1px] scroll-mt-[300px] lg:scroll-mt-[120px] ${g === actual ? "bg-amber-300 text-text-primary ring-2 ring-amber-400" : "bg-amber-100 text-text-primary"}`}
      >
        {text.slice(p, p + q.length)}
      </mark>,
    );
    cursor = p + q.length;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

// ─── Parlants ────────────────────────────────────────────────────────────────

function ParlantsPanel({
  ple,
  torns,
  parlants,
  filtre,
  setFiltre,
  potEditar,
}: {
  ple: PleDetall;
  torns: PleTorn[];
  parlants: string[];
  filtre: Set<string>;
  setFiltre: React.Dispatch<React.SetStateAction<Set<string>>>;
  potEditar: boolean;
}) {
  const [obert, setObert] = useState(true);
  const stats = useMemo(() => {
    const segs = ple.transcripcio?.segments ?? [];
    const temps = new Map<string, number>();
    let totalTemps = 0;
    for (const s of segs) {
      if (!s.speaker) continue;
      const d = Math.max(0, s.end - s.start);
      temps.set(s.speaker, (temps.get(s.speaker) ?? 0) + d);
      totalTemps += d;
    }
    const nTorns = new Map<string, number>();
    for (const t of torns) if (t.speaker) nTorns.set(t.speaker, (nTorns.get(t.speaker) ?? 0) + 1);
    return parlants
      .map((sp) => ({
        sp,
        segons: temps.get(sp) ?? 0,
        pct: totalTemps ? ((temps.get(sp) ?? 0) / totalTemps) * 100 : 0,
        torns: nTorns.get(sp) ?? 0,
      }))
      .sort((a, b) => b.segons - a.segons);
  }, [ple.transcripcio, torns, parlants]);

  return (
    <section aria-labelledby="ple-parlants-titol" className="bg-surface border border-border rounded-card shadow-card">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        aria-controls="ple-parlants-llista"
        className="w-full flex items-center gap-8 px-14 py-10 text-left"
      >
        <Users size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="ple-parlants-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
          Parlants <span className="tabular-nums text-text-tertiary">· {parlants.length}</span>
        </h3>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <div id="ple-parlants-llista" className="px-8 pb-10">
          {potEditar && (
            <p className="px-6 pb-8 text-[11px] text-text-tertiary leading-relaxed">
              Prem un parlant per filtrar-ne els torns. Fes servir el llapis per posar-li nom (p. ex. «Alcaldessa»).
            </p>
          )}
          <ul className="space-y-2">
            {stats.map((s) => (
              <ParlantFila
                key={s.sp}
                ple={ple}
                speaker={s.sp}
                segons={s.segons}
                pct={s.pct}
                torns={s.torns}
                seleccionat={filtre.has(s.sp)}
                onToggle={() =>
                  setFiltre((f) => {
                    const n = new Set(f);
                    if (n.has(s.sp)) n.delete(s.sp);
                    else n.add(s.sp);
                    return n;
                  })
                }
                potEditar={potEditar}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function ParlantFila({
  ple,
  speaker,
  segons,
  pct,
  torns,
  seleccionat,
  onToggle,
  potEditar,
}: {
  ple: PleDetall;
  speaker: string;
  segons: number;
  pct: number;
  torns: number;
  seleccionat: boolean;
  onToggle: () => void;
  potEditar: boolean;
}) {
  const { success: toastOk, error: toastError } = useToast();
  const { editar } = usePlensMutacions();
  const [editant, setEditant] = useState(false);
  const [valor, setValor] = useState("");
  const nom = nomParlant(speaker, ple.parlants);
  const color = colorParlant(speaker);

  async function desa() {
    const nou = valor.trim();
    if (nou === (ple.parlants[speaker] ?? "").trim()) {
      setEditant(false);
      return;
    }
    try {
      // S'envia el mapa sencer; un nom buit torna al nom per defecte («Parlant N»)
      await editar.mutateAsync({ id: ple.id, parlants: { ...ple.parlants, [speaker]: nou } });
      setEditant(false);
      toastOk(nou ? `Ara es diu «${nou}»` : "Nom restablert");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar el nom");
    }
  }

  if (editant) {
    return (
      <li>
        <form
          className="flex items-center gap-6 px-6 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            desa();
          }}
        >
          <AvatarParlant speaker={speaker} nom={valor || nom} size={26} />
          <label className="flex-1 min-w-0">
            <span className="sr-only">Nom de {nomParlant(speaker, {})}</span>
            <input
              autoFocus
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setEditant(false)}
              placeholder={nomParlant(speaker, {})}
              maxLength={80}
              className={`${controlCls} h-[32px]`}
            />
          </label>
          <IconButton label="Desa el nom" type="submit" disabled={editar.isPending} size={30} className="text-brand">
            {editar.isPending ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
          </IconButton>
          <IconButton label="Cancel·la" onClick={() => setEditant(false)} size={30}>
            <X size={14} />
          </IconButton>
        </form>
      </li>
    );
  }

  return (
    <li className="group flex items-center gap-4">
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={seleccionat}
        className={`flex-1 min-w-0 flex items-center gap-8 px-6 py-6 rounded-small text-left transition-colors ${
          seleccionat ? `bg-brand-light ring-1 ring-inset ${color.ring}` : "hover:bg-background"
        }`}
      >
        <AvatarParlant speaker={speaker} nom={nom} size={28} />
        <span className="flex-1 min-w-0">
          <span className="flex items-baseline gap-6">
            <span className="text-[13px] font-semibold text-text-primary truncate">{nom}</span>
            <span className="ml-auto text-[11px] font-semibold tabular-nums text-text-secondary">{Math.round(pct)}%</span>
          </span>
          <span className="block mt-3 h-[4px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
            <span className={`block h-full rounded-full ${color.dot}`} style={{ width: `${Math.max(2, pct)}%` }} />
          </span>
          <span className="block mt-3 text-[11px] text-text-tertiary tabular-nums">
            {formatTemps(segons)} · {torns} {torns === 1 ? "torn" : "torns"}
          </span>
        </span>
      </button>
      {potEditar && (
        <IconButton
          label={`Canvia el nom de ${nom}`}
          onClick={() => {
            setValor(ple.parlants[speaker] ?? "");
            setEditant(true);
          }}
          size={32}
          className="sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
        >
          <Pencil size={13} />
        </IconButton>
      )}
    </li>
  );
}

// ─── Àudio ───────────────────────────────────────────────────────────────────

function useAra(intervalMs: number): number {
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAra(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return ara;
}

function compteEnrere(expira: string | null, ara: number): { text: string; caducat: boolean; aviat: boolean } {
  if (!expira) return { text: "", caducat: false, aviat: false };
  const ms = new Date(expira).getTime() - ara;
  if (Number.isNaN(ms)) return { text: "", caducat: false, aviat: false };
  if (ms <= 0) return { text: "Caducat", caducat: true, aviat: false };
  const min = Math.floor(ms / 60000);
  const h = Math.floor(min / 60);
  const text = h > 0 ? `Caduca d'aquí ${h} h ${min % 60} min` : min > 0 ? `Caduca d'aquí ${min} min` : "Caduca d'aquí menys d'1 min";
  return { text, caducat: false, aviat: ms < 60 * 60 * 1000 };
}

function AudioPanel({ ple }: { ple: PleDetall }) {
  const { success: toastOk, error: toastError } = useToast();
  const { accio } = usePlensMutacions();
  const ara = useAra(30_000);
  const { audio } = ple;
  const ce = compteEnrere(audio.expira, ara);
  const enllac = audio.enllac && !ce.caducat ? audio.enllac : null;

  async function regenera() {
    try {
      await accio.mutateAsync({ id: ple.id, accio: "regenerar-enllac" });
      toastOk(`Enllaç nou vàlid durant ${PLE_ENLLAC_HORES} h`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut generar l'enllaç");
    }
  }

  async function copia() {
    if (enllac && (await copiaText(enllac))) toastOk("Enllaç copiat");
    else toastError("No s'ha pogut copiar");
  }

  const detall = [audio.format?.toUpperCase(), formatMida(audio.midaBytes)].filter(Boolean).join(" · ");

  return (
    <section aria-labelledby="ple-audio-titol" className="bg-surface border border-border rounded-card shadow-card p-14 space-y-10">
      <div className="flex items-center gap-8">
        <Download size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="ple-audio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">Àudio</h3>
        {detall && <span className="text-[11px] text-text-tertiary tabular-nums">{detall}</span>}
      </div>

      {!audio.disponible ? (
        <p className="text-[12px] text-text-secondary leading-relaxed">L&apos;àudio d&apos;aquest ple ja no es conserva al servidor.</p>
      ) : (
        <>
          {enllac ? (
            <div className="space-y-6">
              <div className="flex items-center gap-4">
                <label className="flex-1 min-w-0">
                  <span className="sr-only">Enllaç públic temporal de l&apos;àudio</span>
                  <input
                    readOnly
                    value={enllac}
                    onFocus={(e) => e.currentTarget.select()}
                    className={`${controlCls} h-[32px] font-mono text-[11px] text-text-secondary`}
                  />
                </label>
                <IconButton label="Copia l'enllaç" onClick={copia} size={32}>
                  <Copy size={14} />
                </IconButton>
                <a
                  href={enllac}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Descarrega l'àudio"
                  title="Descarrega l'àudio"
                  className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background shrink-0"
                >
                  <Download size={14} />
                </a>
              </div>
              <p className={`flex items-center gap-5 text-[11px] ${ce.aviat ? "text-amber-700 font-semibold" : "text-text-tertiary"}`}>
                <Clock size={11} aria-hidden /> {ce.text || "Enllaç temporal"}
              </p>
            </div>
          ) : (
            <p className="flex items-start gap-6 text-[12px] text-text-secondary leading-relaxed">
              <Link2 size={13} className="mt-[2px] text-text-tertiary shrink-0" aria-hidden />
              {audio.enllac ? "L'enllaç de descàrrega ha caducat." : "No hi ha cap enllaç de descàrrega actiu."}
            </p>
          )}
          <ActionButton variant="secondary" size="sm" onClick={regenera} loading={accio.isPending} className="w-full">
            {!accio.isPending && <RefreshCw size={13} aria-hidden />}
            {enllac ? `Regenera l'enllaç (${PLE_ENLLAC_HORES} h)` : `Genera un enllaç (${PLE_ENLLAC_HORES} h)`}
          </ActionButton>
          <p className="text-[11px] text-text-tertiary leading-relaxed">
            Qualsevol persona amb l&apos;enllaç pot descarregar l&apos;àudio fins que caduqui. Comparteix-lo només amb qui calgui.
          </p>
        </>
      )}
    </section>
  );
}
