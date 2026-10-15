"use client";

/**
 * Visor de la transcripció d'un ple: reproductor de YouTube sincronitzat,
 * torns de paraula atribuïts als regidors (tornsEfectius), cerca amb
 * ressaltat, identificació de parlants, selecció múltiple de torns per
 * corregir-ne l'atribució, temps de paraula per persona i grup, exportació i
 * enllaç de l'àudio. Admet ?t=segons per obrir el ple en un moment concret.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle, Archive, ArrowLeft, ArrowRight, Ban, CalendarDays, Check, ChevronDown, ChevronUp, Clapperboard, Clock, Copy, Cpu, Download, FileDown, FileText,
  Hourglass, Languages, Link2, ListChecks, ListOrdered, ListPlus, Loader2, Megaphone, MoreHorizontal, PenLine, Pencil, Play, RefreshCw, RotateCcw, Sparkles, Subtitles,
  FolderPlus, HardDrive, TextQuote, UserCheck, UserPlus, Users, Video, VideoOff, X, Youtube,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import {
  ActionButton, EmptyState, Field, IconButton, MenuItem, MenuLabel, Modal, Popover, SearchInput, ToolButton, controlCls, textareaCls,
} from "@/components/municipi/tauler/ui";
import {
  PLE_ENLLAC_HORES,
  PLE_ESTAT_LABEL,
  agruparTorns,
  esEstatActiu,
  formatTemps,
  formatTempsSrt,
  nomParlant,
  parlantsDe,
  periodeDiferentDeData,
  periodeEfectiu,
  enllacVideoPle,
  esPleYoutube,
  nomOrigenVideo,
  type Periode,
  type PleDetall,
  type PleTorn,
} from "@/lib/municipi-plens";
import { dataReferenciaPle, regidorDelSegment, tornsEfectius, type GrupMunicipal, type Regidor, type TornEfectiu } from "@/lib/municipi-grups";
import { PlensApiError, usePleDetall, usePlensMutacions, type PleEdicioInput } from "./usePlens";
import { useGrups, useGrupsIndex, type GrupsIndex } from "./useGrups";
import {
  AvatarRegidor, RegidorPicker, RegidorPickerButton, colorDeGrup, grupDeRegidorEnData, grupPerClau, type ValorRegidor,
} from "./regidors-ui";
import {
  AvatarParlant, BarraProgres, EstatBadge, Miniatura, SelectorPeriode, colorParlant, copiaText, dataInput, descarregaText,
  estatBarCls, formatDataPle, formatMida, mateixPeriode, nomFitxer, periodeDeData, tempsRelatiu, titolPeriode,
} from "./ui";
import type { YoutubePlayerHandle } from "./YoutubePlayer";
import { PleVideoPlayer, type PleVideoFont } from "./PleVideoPlayer";
import { AnalisiRefsProvider, normalitzaAnalisi, plural, type AnalisiRefs } from "./ia/comu";
import { AnalisiPleVista } from "./ia/AnalisiPleVista";
import type { AnalisiPle } from "@/lib/municipi-plens-ia";
import { McpGuia } from "./ia/McpGuia";
import { PleDocuments } from "./PleDocuments";
import { useLongPress } from "@/components/drive/useLongPress";
import { AltaveuApiError, altaveuFetch } from "@/components/altaveu/useAltaveu";
import { MenuContextual, type ItemMenuContextual } from "@/components/altaveu/rapid/TornContextMenu";
import {
  colorHexParlant, durClip, hms, llegeixFormat, plantillaPerDefecte, rutaAltaveuDesDeMunicipi, rutaEditorDesDeMunicipi, tallPerDefecte, tempsDeSeleccio,
  type OrigenRapid, type PleClipContext, type TornClip,
} from "@/components/altaveu/rapid/utils";
import type { CrearProjecteInput, CrearProjecteResponse } from "@/lib/altaveu/api";
import { MARGE_INTERVENCIO, type SegmentContext } from "@/lib/altaveu/base";

// Modals d'Altaveu: només es carreguen quan s'obren (no engreixen el visor dels plens)
const ClipRapidModal = dynamic(() => import("@/components/altaveu/rapid/ClipRapidModal").then((m) => m.ClipRapidModal), { ssr: false });
const AfegeixAProjecte = dynamic(() => import("@/components/altaveu/rapid/AfegeixAProjecte").then((m) => m.AfegeixAProjecte), { ssr: false });

export function PleVisor({ id }: { id: string }) {
  const { basePath } = useMunicipi();
  const { data: ple, isLoading, isError, error, refetch, isFetching } = usePleDetall(id);
  const grupsQ = useGrups();
  const index = useGrupsIndex(grupsQ.data);
  // Data de referència per a l'historial del consistori (grups i regidors d'aquell dia)
  const dataPle = ple?.dataPle ?? null;
  const periodeAny = ple?.periodeAny ?? null;
  const periodeMes = ple?.periodeMes ?? null;
  const dataRef = useMemo(() => dataReferenciaPle({ dataPle, periodeAny, periodeMes }), [dataPle, periodeAny, periodeMes]);

  if (isLoading) return <VisorSkeleton />;

  if (isError || !ple) {
    const noTrobat = error instanceof PlensApiError && error.status === 404;
    return (
      <div className="max-w-6xl space-y-16">
        <TornaEnllac href={`${basePath}/plens/llista`} />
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
      <TornaEnllac href={`${basePath}/plens/llista`} />
      <Capcalera ple={ple} index={index} dataRef={dataRef} />
      {ple.propostesPendents > 0 && <AvisPropostesPendents n={ple.propostesPendents} />}
      {esEstatActiu(ple.estat) ? (
        <ProcessantPanel ple={ple} />
      ) : ple.estat === "ERROR" || ple.estat === "CANCELLAT" ? (
        <ErrorPanel ple={ple} />
      ) : ple.transcripcio && ple.transcripcio.segments.length > 0 ? (
        <Transcripcio ple={ple} index={index} dataRef={dataRef} grupsCarregats={!!grupsQ.data} />
      ) : (
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<FileText size={20} />}
          title="La transcripció és buida"
          text="El vídeo s'ha processat però no s'hi ha detectat veu. Comprova que el vídeo tingui so."
        />
      )}
      {/* Sense transcripció visible (en procés, error...): l'anàlisi acceptada es continua mostrant; els temps obren YouTube */}
      {!(ple.estat === "COMPLETAT" && ple.transcripcio && ple.transcripcio.segments.length > 0) && ple.analisi != null && (
        <AnalisiSenseVisor ple={ple} index={index} dataRef={dataRef} />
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

// ─── Exportació (amb els noms dels regidors quan n'hi ha) ───────────────────

function nomExportat(regidorId: string | null, speaker: string | null, ple: PleDetall, index: GrupsIndex, dataRef: Date | null): string {
  const r = regidorId ? index.regidorPerId.get(regidorId) : undefined;
  if (!r) return nomParlant(speaker, ple.parlants);
  const g = grupDeRegidorEnData(r, index, dataRef);
  return g ? `${r.nom} (${g.sigles || g.nom})` : r.nom;
}

function exportaTxt(ple: PleDetall, index: GrupsIndex, dataRef: Date | null): string {
  const t = ple.transcripcio;
  if (!t) return "";
  return tornsEfectius(t.segments, ple.parlantsRegidors, ple.segmentsRegidors)
    .map((torn) => `[${formatTemps(torn.start)}] ${nomExportat(torn.regidorId, torn.speaker, ple, index, dataRef)}:\n${torn.text}`)
    .join("\n\n");
}

function exportaSrt(ple: PleDetall, index: GrupsIndex, dataRef: Date | null): string {
  const t = ple.transcripcio;
  if (!t) return "";
  const conegut = (id: string | null) => !!id && index.regidorPerId.has(id);
  return t.segments
    .map((s, i) => ({ s, regidorId: regidorDelSegment(i, s, ple.parlantsRegidors, ple.segmentsRegidors) }))
    .filter(({ s }) => s.text.trim())
    .map(({ s, regidorId }, n) => {
      const qui = conegut(regidorId) || (t.diaritzat && s.speaker) ? `${nomExportat(regidorId, s.speaker, ple, index, dataRef)}: ` : "";
      return `${n + 1}\n${formatTempsSrt(s.start)} --> ${formatTempsSrt(s.end)}\n${qui}${s.text.trim()}`;
    })
    .join("\n\n");
}

function Capcalera({ ple, index, dataRef }: { ple: PleDetall; index: GrupsIndex; dataRef: Date | null }) {
  const { can } = useMunicipi();
  const { success: toastOk, error: toastError } = useToast();
  const potEditar = can("plens", "EDIT");
  const potRetranscriure = can("plens.eliminar", "EDIT") && ple.estat === "COMPLETAT";
  const [editant, setEditant] = useState(false);
  const [desat, setDesat] = useState(false);
  const [confirmaRetranscriure, setConfirmaRetranscriure] = useState(false);
  const titolVisible = ple.titol || `Vídeo ${ple.youtubeId}`;
  const t = ple.transcripcio;
  const periode = periodeEfectiu(ple);
  const diferent = periodeDiferentDeData(ple);
  const dataCelebracio = formatDataPle(ple.dataPle);

  useEffect(() => {
    if (!desat) return;
    const timer = window.setTimeout(() => setDesat(false), 3000);
    return () => window.clearTimeout(timer);
  }, [desat]);

  async function copiaTot() {
    if (!t) return;
    if (await copiaText(exportaTxt(ple, index, dataRef))) toastOk("Transcripció copiada");
    else toastError("No s'ha pogut copiar");
  }

  const meta = [
    dataCelebracio ? `Celebrat el ${dataCelebracio}` : null,
    ple.canal,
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
            <span role="status" aria-live="polite" className="ml-auto">
              {desat && (
                <span className="inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border border-emerald-200 bg-emerald-50 text-emerald-700">
                  <Check size={11} aria-hidden /> Desat
                </span>
              )}
            </span>
          </div>

          {editant ? (
            <DadesPleForm
              ple={ple}
              onCancel={() => setEditant(false)}
              onDesat={() => {
                setEditant(false);
                setDesat(true);
              }}
            />
          ) : (
            <>
              <div className="flex items-start gap-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
                    <h2 className="text-[18px] sm:text-[20px] font-bold text-text-primary leading-tight break-words min-w-0">
                      {periode ? titolPeriode(periode) : titolVisible}
                    </h2>
                    {diferent && dataCelebracio && (
                      <span className="inline-flex items-center gap-4 text-[11px] font-medium px-6 py-[1px] rounded-pill border border-sky-200 bg-sky-50 text-sky-800 whitespace-nowrap">
                        <CalendarDays size={11} aria-hidden /> celebrat el {formatDataPle(ple.dataPle, { day: "numeric", month: "long" })}
                      </span>
                    )}
                  </div>
                  {periode && <p className="mt-4 text-[14px] font-medium text-text-secondary break-words">{titolVisible}</p>}
                </div>
                {potEditar && (
                  <IconButton label="Edita les dades del ple" onClick={() => setEditant(true)} size={32} className="shrink-0 -mt-2">
                    <Pencil size={14} />
                  </IconButton>
                )}
              </div>

              {meta.length > 0 && <p className="text-[12px] text-text-secondary">{meta.join(" · ")}</p>}
              {!periode && potEditar && (
                <p className="text-[12px] text-text-tertiary">
                  Sense data.{" "}
                  <button type="button" onClick={() => setEditant(true)} className="font-medium text-brand underline underline-offset-2 hover:text-brand-hover">
                    Indica quan es va celebrar
                  </button>{" "}
                  per ordenar-lo i atribuir els torns a qui era regidor/a aquell dia.
                </p>
              )}
              {ple.descripcio && <Descripcio text={ple.descripcio} />}
              {ple.ordreDia?.trim() && <OrdreDia text={ple.ordreDia} />}
              {!ple.ordreDia?.trim() && potEditar && (
                <button
                  type="button"
                  onClick={() => setEditant(true)}
                  className="inline-flex items-center gap-5 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary"
                >
                  <ListOrdered size={13} className="text-text-tertiary" aria-hidden /> Afegeix l&apos;ordre del dia
                </button>
              )}
            </>
          )}

          {!editant && <PleDocuments ple={ple} />}

          {ple.versionsArxivades > 0 && (
            <p className="flex items-center gap-6 text-[12px] text-text-secondary">
              <Archive size={13} className="text-text-tertiary shrink-0" aria-hidden />
              {ple.versionsArxivades === 1 ? "1 transcripció anterior arxivada" : `${ple.versionsArxivades} transcripcions anteriors arxivades`}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-6 pt-2">
            {t && t.segments.length > 0 && (
              <>
                <ActionButton size="sm" variant="secondary" onClick={() => descarregaText(nomFitxer(titolVisible, "txt"), exportaTxt(ple, index, dataRef))}>
                  <FileText size={13} aria-hidden /> TXT
                </ActionButton>
                <ActionButton size="sm" variant="secondary" onClick={() => descarregaText(nomFitxer(titolVisible, "srt"), exportaSrt(ple, index, dataRef), "application/x-subrip")}>
                  <Subtitles size={13} aria-hidden /> SRT
                </ActionButton>
                <ActionButton size="sm" variant="secondary" onClick={copiaTot}>
                  <Copy size={13} aria-hidden /> Copia-ho tot
                </ActionButton>
              </>
            )}
            <a
              href={enllacVideoPle(ple)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-5 h-[28px] px-10 rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background"
            >
              {esPleYoutube(ple) ? <Youtube size={13} aria-hidden /> : <Video size={13} aria-hidden />} Obre a {nomOrigenVideo(ple)}
            </a>
            <EstatVideoDrive ple={ple} potEditar={potEditar} />
            {potRetranscriure && (
              <ActionButton size="sm" variant="ghost" onClick={() => setConfirmaRetranscriure(true)} className="sm:ml-auto">
                <RotateCcw size={13} aria-hidden /> Torna a transcriure
              </ActionButton>
            )}
          </div>
        </div>
      </div>
      {potRetranscriure && <RetranscriureDialog ple={ple} open={confirmaRetranscriure} onClose={() => setConfirmaRetranscriure(false)} />}
    </header>
  );
}

/** Descripció amb salts de línia; les llargues es pleguen. */
/**
 * Estat de la còpia local del vídeo al Drive (carpeta privada del municipi:
 * només la veuen els membres amb el permís de plens). Amb permís d'edició, es
 * pot tornar a demanar la descàrrega si ha fallat.
 */
function EstatVideoDrive({ ple, potEditar }: { ple: PleDetall; potEditar: boolean }) {
  const { clioUser } = useMunicipi();
  const { accio } = usePlensMutacions();
  const { success: toastOk, error: toastError } = useToast();
  const v = ple.video;
  if (!v) return null;
  const cls = "inline-flex items-center gap-5 h-[28px] px-10 rounded-small text-[12px] font-semibold";
  async function descarrega() {
    try {
      await accio.mutateAsync({ id: ple.id, accio: "descarregar-video" });
      toastOk("El vídeo s'ha afegit a la cua per desar-lo al Drive");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut encuar la descàrrega");
    }
  }
  if (v.estat === "COMPLETAT") {
    const text = (
      <>
        <HardDrive size={13} aria-hidden /> Al Drive{v.midaBytes ? ` · ${formatMida(v.midaBytes)}` : ""}
      </>
    );
    // El Drive (/arxius) només és per als comptes de Clio; els exclusius de municipi el veuen al visor
    return clioUser && v.driveNodeId ? (
      <Link
        href={`/arxius?obrir=${encodeURIComponent(v.driveNodeId)}`}
        title="Còpia del vídeo al Drive (carpeta privada: només la veuen els membres del municipi amb accés als plens)"
        className={`${cls} text-emerald-700 hover:bg-emerald-50`}
      >
        {text}
      </Link>
    ) : (
      <span className={`${cls} text-emerald-700`} title="El vídeo es reprodueix des de la còpia desada a Clio">{text}</span>
    );
  }
  if (v.estat === "PENDENT" || v.estat === "DESCARREGANT") {
    return (
      <span className={`${cls} text-text-tertiary`} role="status">
        <Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden />
        {v.estat === "PENDENT" ? "Desant al Drive (a la cua)" : `Desant al Drive${v.progres != null ? ` · ${v.progres}%` : ""}`}
      </span>
    );
  }
  if (!potEditar) return null;
  return (
    <ActionButton size="sm" variant="ghost" onClick={descarrega} loading={accio.isPending} title={v.error ?? undefined}>
      {!accio.isPending && <HardDrive size={13} aria-hidden />} {v.estat === "ERROR" ? "Torna a desar al Drive" : "Desa al Drive"}
    </ActionButton>
  );
}

function Descripcio({ text }: { text: string }) {
  const [obert, setObert] = useState(false);
  const llarga = text.length > 280 || text.split("\n").length > 4;
  return (
    <div className="max-w-[72ch]">
      <p className={`text-[13px] text-text-primary leading-relaxed whitespace-pre-line break-words ${llarga && !obert ? "line-clamp-4" : ""}`}>{text}</p>
      {llarga && (
        <button
          type="button"
          onClick={() => setObert((o) => !o)}
          aria-expanded={obert}
          className="mt-2 min-h-[28px] text-[12px] font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary"
        >
          {obert ? "Mostra'n menys" : "Mostra'n més"}
        </button>
      )}
    </div>
  );
}

/** Treu la numeració o les vinyetes que ja porti cada línia («1.», «2)», «-», «•»). */
function puntsOrdreDia(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:\d{1,3}\s*[.)\-–:]|[-–•*·])\s*/, "").trim())
    .filter(Boolean);
}

/** Ordre del dia com a llista numerada (un punt per línia); les llargues es pleguen. */
function OrdreDia({ text }: { text: string }) {
  const [obert, setObert] = useState(false);
  const punts = puntsOrdreDia(text);
  if (!punts.length) return null;
  const MAX = 5;
  const visibles = obert ? punts : punts.slice(0, MAX);
  return (
    <section aria-labelledby="ple-ordre-titol" className="max-w-[72ch] rounded-small border border-border bg-background/60 px-12 py-10">
      <h3 id="ple-ordre-titol" className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
        <ListOrdered size={12} aria-hidden /> Ordre del dia <span className="tabular-nums font-semibold normal-case tracking-normal">· {punts.length} {punts.length === 1 ? "punt" : "punts"}</span>
      </h3>
      <ol className="mt-6 space-y-4">
        {visibles.map((p, i) => (
          <li key={i} className="flex items-baseline gap-8 text-[13px] text-text-primary leading-relaxed">
            <span className="w-[18px] shrink-0 text-right text-[11px] font-bold tabular-nums text-text-tertiary">{i + 1}.</span>
            <span className="min-w-0 break-words">{p}</span>
          </li>
        ))}
      </ol>
      {punts.length > MAX && (
        <button
          type="button"
          onClick={() => setObert((o) => !o)}
          aria-expanded={obert}
          className="mt-4 min-h-[28px] text-[12px] font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary"
        >
          {obert ? "Mostra'n menys" : `Mostra tot l'ordre del dia (${punts.length} punts)`}
        </button>
      )}
    </section>
  );
}

/** Bloc editable «Dades del ple»: títol, data, període, descripció i ordre del dia. */
function DadesPleForm({ ple, onCancel, onDesat }: { ple: PleDetall; onCancel: () => void; onDesat: () => void }) {
  const { error: toastError } = useToast();
  const { editar } = usePlensMutacions();
  const [titol, setTitol] = useState(ple.titol ?? "");
  const [data, setData] = useState(dataInput(ple.dataPle));
  const [periode, setPeriode] = useState<Periode | null>(ple.periodeAny && ple.periodeMes ? { any: ple.periodeAny, mes: ple.periodeMes } : null);
  const [descripcio, setDescripcio] = useState(ple.descripcio ?? "");
  const [ordreDia, setOrdreDia] = useState(ple.ordreDia ?? "");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const base = periodeDeData(data);
  const efectiu = periode ?? base;

  async function desa() {
    setErrorMsg(null);
    const body: PleEdicioInput = {};
    const nouTitol = titol.trim();
    if (nouTitol && nouTitol !== (ple.titol ?? "")) body.titol = nouTitol;
    if (data !== dataInput(ple.dataPle)) body.dataPle = data || null;
    // Un període igual al mes de la data es desa com a «igual que la data» (null)
    const nouPeriode = periode && !mateixPeriode(periode, base) ? periode : null;
    const abans = ple.periodeAny && ple.periodeMes ? { any: ple.periodeAny, mes: ple.periodeMes } : null;
    if (!(nouPeriode === null && abans === null) && !mateixPeriode(nouPeriode, abans)) body.periode = nouPeriode;
    const novaDesc = descripcio.trim();
    if (novaDesc !== (ple.descripcio ?? "").trim()) body.descripcio = novaDesc || null;
    const nouOrdre = ordreDia.trim();
    if (nouOrdre !== (ple.ordreDia ?? "").trim()) body.ordreDia = nouOrdre || null;
    if (Object.keys(body).length === 0) {
      onCancel();
      return;
    }
    try {
      await editar.mutateAsync({ id: ple.id, ...body });
      onDesat();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "No s'han pogut desar els canvis";
      setErrorMsg(msg);
      toastError(msg);
    }
  }

  return (
    <form
      aria-labelledby="ple-dades-titol"
      className="rounded-small border border-border bg-background/60 p-12 space-y-12"
      onSubmit={(e) => {
        e.preventDefault();
        desa();
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <h3 id="ple-dades-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
        Dades del ple
      </h3>
      <Field label="Títol" hint={!titol.trim() && ple.titol ? "El títol no pot quedar buit: es mantindrà l'actual." : undefined}>
        <input autoFocus value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={300} className={`${controlCls} font-semibold`} placeholder={`Vídeo ${ple.youtubeId}`} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
        <Field label="Data de celebració">
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={controlCls} />
        </Field>
        <SelectorPeriode
          value={periode}
          onChange={setPeriode}
          base={base}
          label="Període"
          hint={
            <>
              Mes al qual correspon (p. ex. el ple d&apos;agost celebrat al juliol).
              {efectiu && <> Es mostrarà com a <strong className="font-semibold text-text-secondary">{titolPeriode(efectiu).toLowerCase()}</strong>.</>}
            </>
          }
        />
      </div>
      <Field label="Descripció">
        <textarea
          value={descripcio}
          onChange={(e) => setDescripcio(e.target.value)}
          rows={4}
          maxLength={10000}
          placeholder="Observacions, si és extraordinari, incidències..."
          className={`${textareaCls} min-h-[96px] resize-y`}
        />
      </Field>
      <Field label="Ordre del dia" hint="Un punt per línia. Es mostrarà numerat i la IA el farà servir per estructurar l'anàlisi.">
        <textarea
          value={ordreDia}
          onChange={(e) => setOrdreDia(e.target.value)}
          rows={6}
          maxLength={20000}
          placeholder={"Aprovació de l'acta de la sessió anterior\nDictamen sobre les ordenances fiscals\nMoció sobre l'habitatge\nPrecs i preguntes"}
          className={`${textareaCls} min-h-[120px] resize-y`}
        />
      </Field>
      {errorMsg && (
        <p role="alert" className="flex items-start gap-6 text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-10 py-8">
          <AlertTriangle size={13} className="mt-[1px] shrink-0" aria-hidden /> {errorMsg}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-6">
        <ActionButton variant="ghost" size="sm" onClick={onCancel}>Cancel·la</ActionButton>
        <ActionButton type="submit" size="sm" loading={editar.isPending}>
          {!editar.isPending && <Check size={13} aria-hidden />} Desa
        </ActionButton>
      </div>
    </form>
  );
}

function RetranscriureDialog({ ple, open, onClose }: { ple: PleDetall; open: boolean; onClose: () => void }) {
  const { success: toastOk, error: toastError } = useToast();
  const { accio } = usePlensMutacions();
  const identificats = Object.keys(ple.parlantsRegidors).length + Object.keys(ple.segmentsRegidors).length > 0;

  async function confirma() {
    try {
      await accio.mutateAsync({ id: ple.id, accio: "reintentar" });
      onClose();
      toastOk("Tornat a posar a la cua. La transcripció anterior s'ha arxivat.");
    } catch (e) {
      toastError(
        e instanceof PlensApiError && e.status === 403
          ? "No tens permís per tornar a transcriure plens"
          : e instanceof Error ? e.message : "No s'ha pogut tornar a transcriure",
      );
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Tornar a transcriure el ple?" width={480}>
      <div className="space-y-12 text-[13px] text-text-secondary leading-relaxed">
        <p>Clio tornarà a descarregar l&apos;àudio i a fer la transcripció i la separació de veus des de zero.</p>
        <ul className="space-y-8">
          <li className="flex items-start gap-8">
            <Archive size={14} className="mt-[3px] text-text-tertiary shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold text-text-primary">La transcripció actual s&apos;arxiva, no es perd.</strong> Quedarà desada com a versió anterior.
            </span>
          </li>
          <li className="flex items-start gap-8">
            <UserCheck size={14} className="mt-[3px] text-amber-600 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold text-text-primary">Caldrà tornar a identificar qui parla.</strong> La nova separació de veus numera els parlants
              de nou, de manera que les assignacions a regidors{identificats ? " i les correccions de torns que hi ha ara" : ""} no es poden traslladar.
            </span>
          </li>
          <li className="flex items-start gap-8">
            <Clock size={14} className="mt-[3px] text-text-tertiary shrink-0" aria-hidden />
            <span>Mentre es processa, el ple no tindrà transcripció visible.</span>
          </li>
        </ul>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
          <ActionButton variant="secondary" onClick={onClose}>Cancel·la</ActionButton>
          <ActionButton variant="danger" onClick={confirma} loading={accio.isPending}>
            {!accio.isPending && <RotateCcw size={14} aria-hidden />} Torna a transcriure
          </ActionButton>
        </div>
      </div>
    </Modal>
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
function tornActual(torns: { start: number; end: number }[], t: number, marge = 3): number {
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
  if (res >= 0 && t > torns[res].end + marge) return -1; // silenci entre torns
  return res;
}

function prefereixMenysMoviment(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Clau d'un torn per filtrar i agrupar: el regidor atribuït (si encara existeix)
 * o, si no, el parlant de la diarització.
 *   r:{regidorId} · s:{speaker} · g:{grupId|""} (filtre per grup) · n (no identificats)
 */
function clauTorn(torn: TornEfectiu, index: GrupsIndex): string {
  return torn.regidorId && index.regidorPerId.has(torn.regidorId) ? `r:${torn.regidorId}` : `s:${torn.speaker ?? "?"}`;
}

/** Grup del regidor EL DIA DEL PLE (historial), no el grup actual. */
function grupDelRegidor(r: Regidor | undefined, index: GrupsIndex, dataRef: Date | null): GrupMunicipal | null {
  return grupDeRegidorEnData(r, index, dataRef);
}

function coincideixFiltre(torn: TornEfectiu, filtre: Set<string>, index: GrupsIndex, dataRef: Date | null): boolean {
  if (filtre.size === 0) return true;
  const regidor = torn.regidorId ? index.regidorPerId.get(torn.regidorId) : undefined;
  const clau = regidor ? `r:${regidor.id}` : `s:${torn.speaker ?? "?"}`;
  if (filtre.has(clau)) return true;
  if (!regidor) return filtre.has("n");
  return filtre.has(`g:${grupDelRegidor(regidor, index, dataRef)?.id ?? ""}`);
}

function etiquetaFiltre(clau: string, index: GrupsIndex, parlants: Record<string, string>): string {
  if (clau === "n") return "No identificats";
  const v = clau.slice(2);
  if (clau.startsWith("r:")) return index.regidorPerId.get(v)?.nom ?? "Regidor";
  if (clau.startsWith("g:")) {
    const g = grupPerClau(v, index);
    return g ? g.sigles || g.nom : "Sense grup";
  }
  return nomParlant(v === "?" ? null : v, parlants);
}

function Transcripcio({ ple, index, dataRef, grupsCarregats }: { ple: PleDetall; index: GrupsIndex; dataRef: Date | null; grupsCarregats: boolean }) {
  const t = ple.transcripcio!;
  const { can, clioUser } = useMunicipi();
  const potEditar = can("plens", "EDIT");
  const { success: toastOk, error: toastError } = useToast();
  const { assignar } = usePlensMutacions();
  const searchParams = useSearchParams();
  const playerRef = useRef<YoutubePlayerHandle>(null);
  const [temps, setTemps] = useState(0);
  const [reproduint, setReproduint] = useState(false);
  const [segueix, setSegueix] = useState(true);
  const [videoAmagat, setVideoAmagat] = useState(false);
  const [filtre, setFiltre] = useState<Set<string>>(new Set());
  const [cerca, setCerca] = useState("");
  const [matchActual, setMatchActual] = useState(0);
  const [destacat, setDestacat] = useState(-1);
  // Selecció múltiple de torns
  const [modeSeleccio, setModeSeleccio] = useState(false);
  const [seleccio, setSeleccio] = useState<Set<number>>(new Set());
  const ancora = useRef<number | null>(null);
  // Vista principal: transcripció o anàlisi IA acceptada (?vista=analisi)
  const analisiNorm = useMemo(() => normalitzaAnalisi(ple.analisi), [ple.analisi]);
  const [vista, setVista] = useState<"transcripcio" | "analisi">(() =>
    analisiNorm && searchParams?.get("vista") === "analisi" && !searchParams?.get("t") ? "analisi" : "transcripcio",
  );
  const vistaRef = useRef<HTMLDivElement>(null);
  const obreAnalisi = useCallback(() => {
    setVista("analisi");
    requestAnimationFrame(() => vistaRef.current?.scrollIntoView({ block: "start", behavior: prefereixMenysMoviment() ? "auto" : "smooth" }));
  }, []);

  const torns = useMemo(
    () => tornsEfectius(t.segments, ple.parlantsRegidors, ple.segmentsRegidors),
    [t.segments, ple.parlantsRegidors, ple.segmentsRegidors],
  );
  const parlants = useMemo(() => parlantsDe(t.segments), [t.segments]);
  const ambCorreccions = Object.keys(ple.segmentsRegidors).length > 0;
  const mostraParlant = t.diaritzat || ambCorreccions || Object.keys(ple.parlantsRegidors).length > 0;
  const q = plega(cerca.trim());

  const actiu = useMemo(() => tornActual(torns, temps), [torns, temps]);

  const visibles = useMemo(
    () => torns.map((torn, idx) => ({ torn, idx })).filter(({ torn }) => coincideixFiltre(torn, filtre, index, dataRef)),
    [torns, filtre, index, dataRef],
  );

  // Els torns es reagrupen després de cada assignació: la selecció per índex deixa de valer
  useEffect(() => {
    setSeleccio(new Set());
    ancora.current = null;
  }, [torns]);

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

  // Enllaç directe a un moment del ple (?t=segons): ressalta el torn i deixa el salt a la cua del reproductor
  const tParam = searchParams?.get("t") ?? null;
  const tGestionat = useRef<string | null>(null);
  useEffect(() => {
    if (!tParam || tGestionat.current === tParam || torns.length === 0) return;
    tGestionat.current = tParam;
    const segons = Number(tParam);
    if (!Number.isFinite(segons) || segons < 0) return;
    const idx = Math.max(0, tornActual(torns, segons, Number.POSITIVE_INFINITY));
    setVista("transcripcio");
    setFiltre(new Set());
    setDestacat(idx);
    salta(segons);
    requestAnimationFrame(() => {
      document.getElementById(`ple-torn-${idx}`)?.scrollIntoView({ block: "center", behavior: "auto" });
    });
  }, [tParam, torns, salta]);

  useEffect(() => {
    if (destacat < 0) return;
    const timer = window.setTimeout(() => setDestacat(-1), 6000);
    return () => window.clearTimeout(timer);
  }, [destacat]);

  const mouMatch = (d: number) => {
    if (total) setMatchActual((m) => (m + d + total) % total);
  };

  // ── Selecció ──
  const commutaSeleccio = (idx: number, rang: boolean) => {
    setSeleccio((prev) => {
      const n = new Set(prev);
      if (rang && ancora.current != null) {
        const a = visibles.findIndex((v) => v.idx === ancora.current);
        const b = visibles.findIndex((v) => v.idx === idx);
        if (a >= 0 && b >= 0) {
          const [i0, i1] = a < b ? [a, b] : [b, a];
          for (let i = i0; i <= i1; i++) n.add(visibles[i].idx);
          return n;
        }
      }
      if (n.has(idx)) n.delete(idx);
      else n.add(idx);
      ancora.current = idx;
      return n;
    });
  };

  // Callbacks estables per als torns (memo): llegeixen l'estat actual per ref
  const activaRef = useRef<(idx: number, shift: boolean) => void>(() => {});
  activaRef.current = (idx, shift) => {
    if (modeSeleccio) commutaSeleccio(idx, shift);
    else salta(torns[idx].start);
  };
  const commutaRef = useRef(commutaSeleccio);
  commutaRef.current = commutaSeleccio;
  const onActiva = useCallback((idx: number, shift: boolean) => activaRef.current(idx, shift), []);
  const onCommuta = useCallback((idx: number, shift: boolean) => commutaRef.current(idx, shift), []);

  const surtSeleccio = useCallback(() => {
    setModeSeleccio(false);
    setSeleccio(new Set());
    ancora.current = null;
  }, []);

  useEffect(() => {
    if (!modeSeleccio) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) surtSeleccio();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modeSeleccio, surtSeleccio]);

  /** Persones presents als torns visibles, per a «Selecciona tots els de…». */
  const persones = useMemo(() => {
    const m = new Map<string, { clau: string; nom: string; n: number; color: string }>();
    for (const { torn } of visibles) {
      const clau = clauTorn(torn, index);
      const e = m.get(clau);
      if (e) e.n++;
      else {
        const r = torn.regidorId ? index.regidorPerId.get(torn.regidorId) : undefined;
        m.set(clau, {
          clau,
          nom: r ? r.nom : nomParlant(torn.speaker, ple.parlants),
          n: 1,
          color: r ? colorDeGrup(grupDelRegidor(r, index, dataRef)) : "",
        });
      }
    }
    return Array.from(m.values()).sort((a, b) => b.n - a.n);
  }, [visibles, index, ple.parlants, dataRef]);

  const seleccionaDe = (clau: string) => {
    setModeSeleccio(true);
    setSeleccio(new Set(visibles.filter(({ torn }) => clauTorn(torn, index) === clau).map((v) => v.idx)));
    ancora.current = null;
  };

  async function assignaSeleccio(valor: ValorRegidor) {
    const triats = Array.from(seleccio).filter((i) => torns[i]);
    if (!triats.length) return;
    const indexs = triats.flatMap((i) => torns[i].segments);
    const n = triats.length;
    const desti =
      valor === null ? "Correcció treta" : valor === "" ? "Marcats com a no identificats" : `Assignats a ${index.regidorPerId.get(valor)?.nom ?? "regidor"}`;
    try {
      await assignar.mutateAsync({ id: ple.id, assignarSegments: { indexs, regidorId: valor } });
      toastOk(`${desti}: ${n} ${n === 1 ? "torn" : "torns"}`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar l'assignació");
    }
  }

  const tornActiu = actiu >= 0 ? torns[actiu] : null;
  const regidorActiu = tornActiu?.regidorId ? index.regidorPerId.get(tornActiu.regidorId) : undefined;
  const barraBottom = clioUser ? "bottom-[68px] lg:bottom-16" : "bottom-12";

  // ── Menú contextual de les intervencions i Altaveu ──
  const { basePath, slug } = useMunicipi();
  const router = useRouter();
  const potAltaveu = can("altaveu", "EDIT") && !!ple.youtubeId;
  const [enviantAltaveu, setEnviantAltaveu] = useState(false);
  const [afegirA, setAfegirA] = useState<Array<{ inici: number; fi: number }> | null>(null);
  const obreAltaveu = useCallback(() => router.push(rutaAltaveuDesDeMunicipi(basePath, clioUser, slug)), [router, basePath, clioUser, slug]);
  const obreProjecte = useCallback((id: string) => router.push(rutaEditorDesDeMunicipi(basePath, clioUser, id)), [router, basePath, clioUser]);
  const creaProjectes = useCallback(
    (input: CrearProjecteInput) => altaveuFetch<CrearProjecteResponse>("/api/altaveu/projectes", { method: "POST", body: JSON.stringify({ espaiSlug: slug, ...input }) }),
    [slug],
  );
  const [menu, setMenu] = useState<{ idx: number; x: number; y: number; variant: "popover" | "sheet"; seleccio: string | null } | null>(null);
  const [rapid, setRapid] = useState<OrigenRapid | null>(null);
  const onMenu = useCallback((idx: number, x: number, y: number, variant: "popover" | "sheet", seleccio: string | null) => {
    setMenu({ idx, x, y, variant, seleccio });
  }, []);

  const duradaPle = ple.duradaSegons || (t.segments.length ? t.segments[t.segments.length - 1].end : 0);
  const segmentsCtx = useMemo<SegmentContext[]>(
    () =>
      t.segments.map((s, i) => ({
        idx: i,
        start: s.start,
        end: s.end,
        text: s.text,
        speaker: s.speaker,
        regidorId: regidorDelSegment(i, s, ple.parlantsRegidors, ple.segmentsRegidors),
      })),
    [t.segments, ple.parlantsRegidors, ple.segmentsRegidors],
  );
  const tornsClip = useMemo<TornClip[]>(
    () =>
      torns.map((torn, idx) => {
        const r = torn.regidorId ? index.regidorPerId.get(torn.regidorId) : undefined;
        const g = grupDelRegidor(r, index, dataRef);
        return {
          idx,
          start: torn.start,
          end: torn.end,
          text: torn.text,
          regidorId: r ? torn.regidorId : null,
          speaker: torn.speaker,
          nom: r?.nom ?? nomParlant(torn.speaker, ple.parlants),
          color: r ? colorDeGrup(g) : colorHexParlant(torn.speaker),
          subtitol: r ? [g ? g.sigles || g.nom : null, r.carrec].filter(Boolean).join(" · ") : undefined,
          segments: torn.segments,
        };
      }),
    [torns, index, dataRef, ple.parlants],
  );
  const titolPle = useMemo(() => {
    const p = periodeEfectiu(ple);
    return p ? titolPeriode(p) : ple.titol || `Vídeo ${ple.youtubeId}`;
  }, [ple]);
  const fontVideo = useMemo<PleVideoFont>(
    () => ({ slug, pleId: ple.id, font: ple.font, youtubeId: ple.youtubeId, youtubeUrl: ple.youtubeUrl, videoEstat: ple.video?.estat }),
    [slug, ple.id, ple.font, ple.youtubeId, ple.youtubeUrl, ple.video?.estat],
  );
  const ctxClip = useMemo<PleClipContext>(
    () => ({ slug, pleId: ple.id, youtubeId: ple.youtubeId, video: fontVideo, titol: titolPle, durada: duradaPle, segments: segmentsCtx, torns: tornsClip }),
    [slug, ple.id, ple.youtubeId, fontVideo, titolPle, duradaPle, segmentsCtx, tornsClip],
  );

  function missatgeAltaveu(e: unknown): string {
    if (e instanceof AltaveuApiError && e.status === 403) return "No tens permís per crear clips d'Altaveu.";
    return e instanceof Error && e.message ? e.message : "No s'ha pogut enviar a Altaveu";
  }

  /** Tall per defecte d'un torn (±10 s; les intervencions molt llargues, el primer minut). */
  function tallTorn(idx: number) {
    const tc = tornsClip[idx];
    return tallPerDefecte(tc.start, tc.end, duradaPle);
  }

  /** «Afegeix a la cua»: projecte nou amb els valors per defecte, sense obrir-lo. */
  async function enviaACua(idx: number) {
    const tc = tornsClip[idx];
    const f = llegeixFormat();
    const tl = tallTorn(idx);
    try {
      const { projecte } = await creaProjectes({
        formatPrincipal: f,
        des: {
          pleMunicipal: { slug, pleId: ple.id, inici: tl.inici, fi: tl.fi, origen: { tipus: "TORN", ref: String(idx) }, regidorId: tc.regidorId },
          plantillaSubtitols: plantillaPerDefecte(f),
        },
      });
      toastOk("Afegit a la cua", { action: { label: "Obre", onClick: () => obreProjecte(projecte.id) } });
    } catch (e) {
      toastError(missatgeAltaveu(e));
    }
  }

  /** Selecció: torns seguits → un sol projecte; separats → un per torn; «replica» amb dos torns → pantalla dividida. */
  async function enviaSeleccioAltaveu(mode?: "replica-dividida") {
    const triats = Array.from(seleccio).filter((i) => torns[i]).sort((a, b) => a - b);
    if (!triats.length || enviantAltaveu) return;
    const contigus = triats.length > 1 && triats.every((v, i) => i === 0 || v === triats[i - 1] + 1);
    const f = mode === "replica-dividida" ? "9:16" : llegeixFormat();
    setEnviantAltaveu(true);
    try {
      const r = await creaProjectes({
        formatPrincipal: f,
        des: {
          // Mateix marge que el menú (±10 s): a cada torn, o als extrems si és un sol projecte
          torns: triats.map((i, k) => ({
            slug,
            pleId: ple.id,
            inici: mode || !contigus || k === 0 ? Math.max(0, torns[i].start - MARGE_INTERVENCIO) : torns[i].start,
            fi: mode || !contigus || k === triats.length - 1 ? Math.min(duradaPle || torns[i].end + MARGE_INTERVENCIO, torns[i].end + MARGE_INTERVENCIO) : torns[i].end,
            regidorId: tornsClip[i].regidorId,
            ref: String(i),
          })),
          mode: mode ?? (contigus ? "un-sol-projecte" : "un-per-torn"),
        },
      });
      const n = 1 + (r.altres?.length ?? 0);
      if (mode) obreProjecte(r.projecte.id);
      else toastOk(n === 1 ? "Afegit a la cua" : `${n} projectes afegits a la cua`, { action: { label: "Obre", onClick: () => (n === 1 ? obreProjecte(r.projecte.id) : obreAltaveu()) } });
      surtSeleccio();
    } catch (e) {
      toastError(missatgeAltaveu(e));
    } finally {
      setEnviantAltaveu(false);
    }
  }

  async function copia(text: string, ok: string) {
    if (await copiaText(text)) toastOk(ok);
    else toastError("No s'ha pogut copiar");
  }

  function itemsMenu(idx: number, seleccio: string | null): ItemMenuContextual[][] {
    const tc = tornsClip[idx];
    const sel = seleccio ? tempsDeSeleccio(tc, segmentsCtx, seleccio) : null;
    const text = seleccio && sel ? seleccio.trim() : tc.text;
    const g = tc.regidorId ? grupDelRegidor(index.regidorPerId.get(tc.regidorId), index, dataRef) : null;
    const dataText = formatDataPle(ple.dataPle);
    const cita = `«${text}» — ${tc.nom}${g ? ` (${g.sigles || g.nom})` : ""}${dataText ? `, ple del ${dataText}` : ""}`;
    const enllac = typeof window !== "undefined" ? `${window.location.origin}${window.location.pathname}?t=${Math.floor(sel?.inici ?? tc.start)}` : "";
    return [
      potAltaveu
        ? [
            {
              key: "clip",
              label: sel ? "Crea un clip del fragment…" : "Crea un clip…",
              icon: Clapperboard,
              destacat: true,
              drecera: "C",
              onClick: () => setRapid({ torn: tc, seleccio: sel ? { ...sel, text } : null }),
            },
            { key: "cua", label: "Afegeix a la cua", icon: ListPlus, onClick: () => void enviaACua(idx) },
            {
              key: "projecte",
              label: "Afegeix al projecte…",
              icon: FolderPlus,
              onClick: () => setAfegirA([sel ? { inici: Math.max(0, sel.inici - 0.15), fi: sel.fi + 0.15 } : tallTorn(idx)]),
            },
          ]
        : [],
      [{ key: "play", label: "Reprodueix des d'aquí", icon: Play, onClick: () => salta(sel?.inici ?? tc.start) }],
      [
        { key: "text", label: sel ? "Copia la selecció" : "Copia el text", icon: Copy, onClick: () => copia(text, "Text copiat") },
        { key: "cita", label: "Copia com a cita", icon: TextQuote, onClick: () => copia(cita, "Cita copiada") },
        {
          key: "enllac",
          label: "Copia l'enllaç",
          icon: Link2,
          onClick: () => undefined,
          fills: [
            { key: "enllac-clio", label: "Al ple a Clio", icon: Link2, onClick: () => copia(enllac, "Enllaç copiat") },
            ...(ple.youtubeId
              ? [{ key: "yt", label: `A ${nomOrigenVideo(ple)}`, icon: esPleYoutube(ple) ? Youtube : Video, onClick: () => copia(enllacVideoPle(ple, sel?.inici ?? tc.start), "Enllaç del vídeo copiat") }]
              : []),
          ],
        },
      ],
      potEditar
        ? [
            {
              key: "sel",
              label: "Selecciona el torn",
              icon: ListChecks,
              onClick: () => {
                setModeSeleccio(true);
                setSeleccio(new Set([idx]));
                ancora.current = idx;
              },
            },
          ]
        : [],
    ];
  }

  function capcaleraMenu(idx: number, variant: "popover" | "sheet", seleccio: string | null) {
    const tc = tornsClip[idx];
    const sel = seleccio ? tempsDeSeleccio(tc, segmentsCtx, seleccio) : null;
    const nParaules = seleccio ? seleccio.trim().split(/\s+/).filter(Boolean).length : 0;
    const meta = `${hms(tc.start)} – ${hms(tc.end)} · ${durClip(tc.end - tc.start)}`;
    const sheet = variant === "sheet";
    return (
      <div className="min-w-0">
        <p className={`${sheet ? "text-[15px]" : "text-[12px]"} font-medium text-text-primary truncate`}>
          {tc.nom}
          {tc.subtitol && <span className="font-normal text-text-tertiary"> · {tc.subtitol.split(" · ")[0]}</span>}
        </p>
        <p className={`${sheet ? "text-[12px]" : "text-[11px]"} font-mono tabular-nums text-text-tertiary`}>{sel ? `Selecció · ${nParaules} ${nParaules === 1 ? "paraula" : "paraules"}` : meta}</p>
        {sheet && <p className="mt-8 text-[13px] text-text-secondary leading-snug line-clamp-2">{sel ? seleccio : tc.text}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-20 lg:gap-y-12 lg:items-start">
      {/* Reproductor: enganxat a dalt a mòbil; columna dreta a escriptori */}
      <div className="sticky top-[52px] lg:top-[68px] z-20 lg:col-start-2 lg:row-start-1 -mx-16 sm:mx-0">
        <div className="bg-surface sm:rounded-card border-y sm:border border-border shadow-card-md overflow-hidden">
          <div className={videoAmagat ? "max-h-0 overflow-hidden" : ""}>
            <PleVideoPlayer
              ref={playerRef}
              video={fontVideo}
              title={`Vídeo del ple: ${ple.titol || ple.youtubeId}`}
              onTime={setTemps}
              onPlayingChange={setReproduint}
            />
          </div>
          <div className="flex items-center gap-8 px-10 py-6 min-h-[40px]">
            <span className="tabular-nums text-[12px] font-semibold text-text-primary">{formatTemps(temps)}</span>
            {tornActiu ? (
              <span className="flex items-center gap-5 min-w-0 text-[12px] text-text-secondary">
                {regidorActiu ? (
                  <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: colorDeGrup(grupDelRegidor(regidorActiu, index, dataRef)) }} aria-hidden />
                ) : (
                  <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${colorParlant(tornActiu.speaker).dot}`} aria-hidden />
                )}
                <span className="truncate">{regidorActiu?.nom ?? nomParlant(tornActiu.speaker, ple.parlants)}</span>
              </span>
            ) : (
              <span className="text-[12px] text-text-tertiary truncate">{reproduint ? "" : "Prem un torn per anar-hi"}</span>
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
        {potEditar && t.diaritzat && parlants.length > 0 && (
          <IdentificacioPanel ple={ple} parlants={parlants} index={index} dataRef={dataRef} grupsCarregats={grupsCarregats} onEscolta={salta} />
        )}
        {mostraParlant && <TempsPanel ple={ple} torns={torns} index={index} dataRef={dataRef} filtre={filtre} setFiltre={setFiltre} />}
        <AnalisiLateral ple={ple} analisi={analisiNorm?.analisi ?? null} vistaActiva={vista === "analisi"} onObre={obreAnalisi} />
        {potEditar && <AudioPanel ple={ple} />}
      </div>

      {/* Columna principal: transcripció o anàlisi IA */}
      <div ref={vistaRef} className="lg:col-start-1 lg:row-start-1 lg:row-span-2 min-w-0 space-y-12 scroll-mt-[300px] lg:scroll-mt-[90px]">
      {analisiNorm && (
        <div className="flex flex-wrap items-center gap-8">
          <div className="inline-flex p-2 rounded-small bg-slate-100 border border-border" role="tablist" aria-label="Contingut del ple">
            {(["transcripcio", "analisi"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                id={`ple-vista-${v}`}
                aria-selected={vista === v}
                aria-controls={`ple-panell-${v}`}
                onClick={() => setVista(v)}
                className={`inline-flex items-center gap-6 h-[32px] px-12 rounded-[6px] text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  vista === v ? "bg-surface text-text-primary font-semibold shadow-card" : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {v === "transcripcio" ? <FileText size={13} aria-hidden /> : <Sparkles size={13} className={vista === v ? "text-brand" : ""} aria-hidden />}
                {v === "transcripcio" ? "Transcripció" : "Anàlisi IA"}
              </button>
            ))}
          </div>
          {vista === "analisi" && <span className="text-[11px] text-text-tertiary">Prem un temps per anar a aquell moment del vídeo</span>}
        </div>
      )}
      {analisiNorm && vista === "analisi" && (
        <div id="ple-panell-analisi" role="tabpanel" aria-labelledby="ple-vista-analisi">
          <AnalisiPanell ple={ple} norm={analisiNorm} index={index} dataRef={dataRef} onSeek={salta} />
        </div>
      )}
      {/* Torns (es manté muntada quan es mira l'anàlisi: conserva la cerca i la selecció) */}
      <section
        id="ple-panell-transcripcio"
        role={analisiNorm ? "tabpanel" : undefined}
        hidden={!!analisiNorm && vista !== "transcripcio"}
        aria-labelledby="ple-transcripcio-titol"
        className="min-w-0 bg-surface border border-border rounded-card shadow-card"
      >
        <div className="flex flex-wrap items-center gap-8 px-12 sm:px-16 py-10 border-b border-border">
          <h3 id="ple-transcripcio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">
            Transcripció <span className="tabular-nums font-semibold normal-case tracking-normal text-text-tertiary">· {torns.length} torns</span>
          </h3>
          {potEditar && !modeSeleccio && (mostraParlant || index.regidors.length > 0) && (
            <ToolButton onClick={() => setModeSeleccio(true)} title="Selecciona torns per assignar-los a un regidor">
              <ListChecks size={14} aria-hidden /> Selecciona
            </ToolButton>
          )}
          <div className="flex items-center gap-4 w-full sm:w-auto">
            <SearchInput
              wrapperClassName="flex-1 sm:w-[220px]"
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

        {modeSeleccio && (
          <div className="flex flex-wrap items-center gap-6 px-12 sm:px-16 py-8 bg-brand-light/50 border-b border-border text-[12px] text-text-secondary">
            <span className="font-semibold text-text-primary mr-2">Selecció:</span>
            <button type="button" className="h-[28px] px-8 rounded-small font-medium hover:bg-white/70 hover:text-text-primary" onClick={() => setSeleccio(new Set(visibles.map((v) => v.idx)))}>
              Tots els visibles
            </button>
            <Popover
              width={260}
              trigger={(open, toggle) => (
                <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="menu" className="inline-flex items-center gap-4 h-[28px] px-8 rounded-small font-medium hover:bg-white/70 hover:text-text-primary">
                  Tots els de… <ChevronDown size={12} aria-hidden />
                </button>
              )}
            >
              {(close) => (
                <div className="max-h-[300px] overflow-y-auto" role="menu">
                  <MenuLabel>Selecciona tots els torns de</MenuLabel>
                  {persones.map((p) => (
                    <MenuItem
                      key={p.clau}
                      role="menuitem"
                      onClick={() => {
                        seleccionaDe(p.clau);
                        close();
                      }}
                    >
                      {p.color ? (
                        <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: p.color }} aria-hidden />
                      ) : (
                        <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${colorParlant(p.clau.slice(2) === "?" ? null : p.clau.slice(2)).dot}`} aria-hidden />
                      )}
                      <span className="flex-1 truncate">{p.nom}</span>
                      <span className="text-[11px] tabular-nums text-text-tertiary">{p.n}</span>
                    </MenuItem>
                  ))}
                </div>
              )}
            </Popover>
            {seleccio.size > 0 && (
              <button type="button" className="h-[28px] px-8 rounded-small font-medium hover:bg-white/70 hover:text-text-primary" onClick={() => setSeleccio(new Set())}>
                Cap
              </button>
            )}
            <span className="hidden md:inline text-[11px] text-text-tertiary">Maj+clic per seleccionar un interval</span>
            <ActionButton variant="ghost" size="sm" onClick={surtSeleccio} className="ml-auto h-[28px]">
              <X size={13} aria-hidden /> Surt
            </ActionButton>
          </div>
        )}

        {filtre.size > 0 && (
          <div className="flex flex-wrap items-center gap-6 px-12 sm:px-16 py-8 bg-background border-b border-border text-[12px] text-text-secondary">
            Només:
            {Array.from(filtre).map((k) => {
              const nom = etiquetaFiltre(k, index, ple.parlants);
              return (
                <span key={k} className="inline-flex items-center gap-4 pl-8 pr-2 py-[1px] rounded-pill border border-border bg-surface text-[11px] font-semibold text-text-primary">
                  {nom}
                  <button
                    type="button"
                    aria-label={`Treu el filtre de ${nom}`}
                    className="w-[18px] h-[18px] inline-flex items-center justify-center rounded-full hover:bg-black/5"
                    onClick={() => setFiltre((f) => { const n = new Set(f); n.delete(k); return n; })}
                  >
                    <X size={11} />
                  </button>
                </span>
              );
            })}
            <button type="button" className="ml-auto font-medium underline underline-offset-2 hover:text-text-primary" onClick={() => setFiltre(new Set())}>
              Mostra tothom
            </button>
          </div>
        )}

        {visibles.length === 0 ? (
          <EmptyState compact icon={<Users size={16} />} title="Cap torn per a aquest filtre" />
        ) : (
          <ol className="divide-y divide-border/70" aria-label="Torns de paraula">
            {visibles.map(({ torn, idx }) => {
              const m = inicis.get(idx);
              const regidor = torn.regidorId ? index.regidorPerId.get(torn.regidorId) : undefined;
              return (
                <TornItem
                  key={`${idx}-${torn.segments[0]}`}
                  idx={idx}
                  torn={torn}
                  nom={regidor?.nom ?? nomParlant(torn.speaker, ple.parlants)}
                  regidor={regidor}
                  grup={grupDelRegidor(regidor, index, dataRef)}
                  corregit={ambCorreccions && torn.segments.some((i) => ple.segmentsRegidors[String(i)] !== undefined)}
                  mostraParlant={mostraParlant}
                  actiu={idx === actiu}
                  destacat={idx === destacat}
                  modeSeleccio={modeSeleccio}
                  seleccionat={seleccio.has(idx)}
                  q={q.length >= 2 ? q : ""}
                  matchBase={m?.base ?? -1}
                  matchPos={m?.pos}
                  matchActual={m && matchActual >= m.base && matchActual < m.base + m.pos.length ? matchActual : -1}
                  onSeek={salta}
                  onActiva={onActiva}
                  onCommuta={onCommuta}
                  onMenu={onMenu}
                />
              );
            })}
          </ol>
        )}

        {menu && torns[menu.idx] && (
          <MenuContextual
            x={menu.x}
            y={menu.y}
            variant={menu.variant}
            label={`Accions sobre la intervenció de ${tornsClip[menu.idx].nom} a ${hms(torns[menu.idx].start)}`}
            capcalera={capcaleraMenu(menu.idx, menu.variant, menu.seleccio)}
            grups={itemsMenu(menu.idx, menu.seleccio)}
            onClose={() => setMenu(null)}
          />
        )}
        {rapid && (
          <ClipRapidModal ctx={ctxClip} origen={rapid} onClose={() => setRapid(null)} />
        )}
        {afegirA && (
          <AfegeixAProjecte
            slug={slug}
            pleId={ple.id}
            talls={afegirA}
            onClose={() => setAfegirA(null)}
            onFet={(p) => toastOk(`Afegit a «${p.titol}»`, { action: { label: "Obre", onClick: () => obreProjecte(p.id) } })}
          />
        )}

        {/* Barra d'accions de la selecció */}
        {modeSeleccio && seleccio.size > 0 && (
          <div className={`sticky ${barraBottom} z-30 px-8 sm:px-12 pb-8`}>
            <div
              role="region"
              aria-label="Accions sobre els torns seleccionats"
              className="flex flex-wrap items-center gap-8 rounded-card bg-slate-900 text-white shadow-card-hover px-12 py-8"
            >
              <span className="text-[13px] font-semibold tabular-nums" aria-live="polite">
                {seleccio.size} {seleccio.size === 1 ? "torn seleccionat" : "torns seleccionats"}
              </span>
              <div className="flex flex-wrap items-center justify-end gap-6 ml-auto">
                {potAltaveu && seleccio.size === 2 && (
                  <button
                    type="button"
                    onClick={() => void enviaSeleccioAltaveu("replica-dividida")}
                    disabled={enviantAltaveu}
                    title="Els dos torns en pantalla dividida (9:16)"
                    className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-white/10 text-white text-[13px] font-semibold ring-1 ring-inset ring-white/20 hover:bg-white/15 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    Rèplica dividida
                  </button>
                )}
                {potAltaveu && (
                  <button
                    type="button"
                    onClick={() => setAfegirA(Array.from(seleccio).filter((i) => torns[i]).sort((a, b) => a - b).map((i) => tallTorn(i)))}
                    disabled={enviantAltaveu}
                    title="Afegeix els torns al final d'un projecte existent"
                    className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-white/10 text-white text-[13px] font-semibold ring-1 ring-inset ring-white/20 hover:bg-white/15 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    Afegeix al projecte…
                  </button>
                )}
                {potAltaveu && (
                  <button
                    type="button"
                    onClick={() => void enviaSeleccioAltaveu()}
                    disabled={enviantAltaveu}
                    title={seleccio.size > 1 ? "Torns seguits: un sol projecte. Torns separats: un projecte per torn." : "Crea un clip d'aquest torn a la cua d'Altaveu"}
                    className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-white/10 text-white text-[13px] font-semibold ring-1 ring-inset ring-white/20 hover:bg-white/15 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                  >
                    {enviantAltaveu ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Megaphone size={14} aria-hidden />}
                    {seleccio.size > 1 ? `Envia ${seleccio.size} torns` : "Envia a Altaveu"}
                  </button>
                )}
                <Popover
                  side="top"
                  align="right"
                  width={300}
                  trigger={(open, toggle) => (
                    <button
                      type="button"
                      onClick={toggle}
                      aria-expanded={open}
                      aria-haspopup="listbox"
                      disabled={assignar.isPending}
                      className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-white text-text-primary text-[13px] font-semibold hover:bg-slate-100 disabled:opacity-60"
                    >
                      {assignar.isPending ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <UserCheck size={14} aria-hidden />}
                      Assigna a…
                    </button>
                  )}
                >
                  {(close) => (
                    <RegidorPicker
                      index={index}
                      data={dataRef}
                      especials={[
                        { valor: "", label: "No identificat", hint: "Públic, veu de fons o algú que no és al consistori" },
                        { valor: null, label: "Treu la correcció", hint: "Torna a l'assignació del parlant" },
                      ]}
                      onTria={(v) => {
                        close();
                        assignaSeleccio(v);
                      }}
                    />
                  )}
                </Popover>
                <IconButton label="Buida la selecció" tone="onDark" onClick={() => setSeleccio(new Set())} size={32}>
                  <X size={15} />
                </IconButton>
              </div>
            </div>
          </div>
        )}
      </section>
      </div>
    </div>
  );
}

const TornItem = memo(function TornItem({
  idx,
  torn,
  nom,
  regidor,
  grup,
  corregit,
  mostraParlant,
  actiu,
  destacat,
  modeSeleccio,
  seleccionat,
  q,
  matchBase,
  matchPos,
  matchActual,
  onSeek,
  onActiva,
  onCommuta,
  onMenu,
}: {
  idx: number;
  torn: TornEfectiu;
  nom: string;
  regidor: Regidor | undefined;
  grup: GrupMunicipal | null;
  corregit: boolean;
  mostraParlant: boolean;
  actiu: boolean;
  destacat: boolean;
  modeSeleccio: boolean;
  seleccionat: boolean;
  q: string;
  matchBase: number;
  matchPos?: number[];
  matchActual: number;
  onSeek: (s: number) => void;
  onActiva: (idx: number, shift: boolean) => void;
  onCommuta: (idx: number, shift: boolean) => void;
  /** Obre el menú contextual del torn (clic dret, mantenir premut, Maj+F10, botó ···) */
  onMenu?: (idx: number, x: number, y: number, variant: "popover" | "sheet", seleccio: string | null) => void;
}) {
  const liRef = useRef<HTMLLIElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  // Mantenir premut (mòbil): full inferior, amb feedback progressiu mentre es prem
  const [prement, setPrement] = useState(false);
  const premTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const premInici = useRef<{ x: number; y: number } | null>(null);
  const lp = useLongPress(
    onMenu
      ? (p) => {
          setPrement(false);
          onMenu(idx, p.x, p.y, "sheet", null);
        }
      : undefined,
    500,
  );
  const aturaPrem = () => {
    if (premTimer.current) clearTimeout(premTimer.current);
    premTimer.current = null;
    premInici.current = null;
    setPrement(false);
  };
  useEffect(() => () => {
    if (premTimer.current) clearTimeout(premTimer.current);
  }, []);

  /** Text seleccionat dins d'aquest torn (per a les accions sobre la selecció) */
  function seleccioDins(): string | null {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !liRef.current) return null;
    const txt = sel.toString().trim();
    if (!txt || !liRef.current.contains(sel.anchorNode) || !liRef.current.contains(sel.focusNode)) return null;
    return txt;
  }

  function obreMenuTeclat() {
    if (!onMenu) return;
    const r = (menuBtnRef.current ?? liRef.current)?.getBoundingClientRect();
    if (!r) return;
    const tactil = window.matchMedia?.("(pointer: coarse)").matches;
    onMenu(idx, r.left, r.bottom + 4, tactil ? "sheet" : "popover", seleccioDins());
  }

  function onContextMenu(e: React.MouseEvent<HTMLLIElement>) {
    if (!onMenu || e.shiftKey) return; // Maj+clic dret: menú natiu del navegador
    e.preventDefault();
    if (lp.isRecentTouch()) return; // el gest de mantenir premut ja obre el full inferior
    if (e.clientX === 0 && e.clientY === 0) {
      obreMenuTeclat(); // tecla Menú: sense coordenades del ratolí
      return;
    }
    onMenu(idx, e.clientX, e.clientY, "popover", seleccioDins());
  }

  function onClick(e: React.MouseEvent<HTMLLIElement>) {
    if (lp.consumeFired()) return;
    if ((e.target as HTMLElement).closest("button, a, input, label, select, textarea")) return;
    const sel = window.getSelection();
    const triantText = !!sel && !sel.isCollapsed && sel.toString().trim().length > 0 && e.currentTarget.contains(sel.anchorNode);
    if (modeSeleccio && e.shiftKey) {
      sel?.removeAllRanges();
    } else if (triantText) return; // l'usuari està seleccionant text per copiar-lo
    onActiva(idx, e.shiftKey);
  }

  const subtitol = regidor ? [grup ? grup.sigles || grup.nom : null, regidor.carrec].filter(Boolean).join(" · ") : "";

  return (
    <li
      ref={liRef}
      id={`ple-torn-${idx}`}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onKeyDown={(e) => {
        if (onMenu && (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) {
          e.preventDefault();
          obreMenuTeclat();
        }
      }}
      onTouchStart={(e) => {
        lp.onTouchStart(e);
        if (!onMenu || e.touches.length !== 1) return;
        premInici.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        if (premTimer.current) clearTimeout(premTimer.current);
        // Petit retard: un toc o un scroll no han de pintar el feedback
        premTimer.current = setTimeout(() => setPrement(true), 150);
      }}
      onTouchMove={(e) => {
        lp.onTouchMove(e);
        const p0 = premInici.current;
        const t0 = e.touches[0];
        if (p0 && t0 && Math.hypot(t0.clientX - p0.x, t0.clientY - p0.y) > 10) aturaPrem();
      }}
      onTouchEnd={(e) => {
        aturaPrem();
        lp.onTouchEnd(e);
      }}
      onTouchCancel={() => {
        aturaPrem();
        lp.onTouchCancel();
      }}
      onMouseDown={(e) => {
        // Maj+clic en mode selecció: evita que el navegador seleccioni text
        if (modeSeleccio && e.shiftKey) e.preventDefault();
      }}
      className={`group relative flex gap-10 sm:gap-12 px-12 sm:px-16 py-12 scroll-mt-[300px] lg:scroll-mt-[90px] cursor-pointer transition-colors duration-300 motion-reduce:transition-none [-webkit-touch-callout:none] [@media(pointer:coarse)]:select-none ${
        seleccionat ? "bg-brand-light" : actiu || prement ? "bg-brand-light/60" : destacat ? "bg-amber-50" : "hover:bg-background/70"
      } ${destacat ? "ring-2 ring-inset ring-amber-300" : ""}`}
      aria-current={actiu ? "true" : undefined}
    >
      {actiu && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand" aria-hidden />}
      {modeSeleccio && (
        <label className="-ml-6 -my-4 w-[32px] h-[32px] shrink-0 flex items-center justify-center rounded-small cursor-pointer hover:bg-white/70">
          <span className="sr-only">Selecciona el torn de {formatTemps(torn.start)} ({nom})</span>
          <input
            type="checkbox"
            checked={seleccionat}
            onChange={() => {}}
            onClick={(e) => onCommuta(idx, e.shiftKey)}
            className="w-[16px] h-[16px] accent-[#0f4c81] cursor-pointer"
          />
        </label>
      )}
      {mostraParlant &&
        (regidor ? <AvatarRegidor regidor={regidor} grup={grup} size={30} /> : <AvatarParlant speaker={torn.speaker} nom={nom} size={30} />)}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 mb-3">
          {mostraParlant && (
            <span className="inline-flex items-baseline gap-6 min-w-0 max-w-full">
              <span className="text-[12px] font-semibold text-text-primary">{nom}</span>
              {subtitol && <span className="text-[11px] text-text-tertiary truncate">{subtitol}</span>}
              {corregit && (
                <span title="Atribució corregida manualment" className="self-center text-text-tertiary">
                  <PenLine size={11} aria-hidden />
                  <span className="sr-only">(atribució corregida manualment)</span>
                </span>
              )}
            </span>
          )}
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
          {onMenu && !modeSeleccio && (
            <button
              ref={menuBtnRef}
              type="button"
              aria-haspopup="menu"
              aria-label={`Accions sobre la intervenció de ${nom} a ${formatTemps(torn.start)}`}
              title="Més accions (clic dret)"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const tactil = window.matchMedia?.("(pointer: coarse)").matches;
                onMenu(idx, r.left, r.bottom + 4, tactil ? "sheet" : "popover", null);
              }}
              className="ml-auto -my-4 -mr-6 w-[28px] h-[28px] [@media(pointer:coarse)]:w-[32px] [@media(pointer:coarse)]:h-[32px] inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100 transition-opacity motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
              <MoreHorizontal size={16} aria-hidden />
            </button>
          )}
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

// ─── Identificació de parlants ───────────────────────────────────────────────

const MAX_PARLANTS_PLEGAT = 6;

function IdentificacioPanel({
  ple,
  parlants,
  index,
  dataRef,
  grupsCarregats,
  onEscolta,
}: {
  ple: PleDetall;
  parlants: string[];
  index: GrupsIndex;
  dataRef: Date | null;
  grupsCarregats: boolean;
  onEscolta: (s: number) => void;
}) {
  const { basePath } = useMunicipi();
  const identificats = parlants.filter((sp) => {
    const r = ple.parlantsRegidors[sp];
    return !!r && index.regidorPerId.has(r);
  }).length;
  const [obert, setObert] = useState(() => identificats < parlants.length);
  const [tots, setTots] = useState(false);

  // Per parlant: temps total i una mostra (primer torn llarg) per reconèixer-ne la veu
  const info = useMemo(() => {
    const segs = ple.transcripcio?.segments ?? [];
    const temps = new Map<string, number>();
    let total = 0;
    for (const s of segs) {
      if (!s.speaker) continue;
      const d = Math.max(0, s.end - s.start);
      temps.set(s.speaker, (temps.get(s.speaker) ?? 0) + d);
      total += d;
    }
    const mostra = new Map<string, PleTorn>();
    const millor = new Map<string, PleTorn>();
    for (const torn of agruparTorns(segs)) {
      if (!torn.speaker) continue;
      if (!mostra.has(torn.speaker) && torn.end - torn.start >= 10) mostra.set(torn.speaker, torn);
      const m = millor.get(torn.speaker);
      if (!m || torn.end - torn.start > m.end - m.start) millor.set(torn.speaker, torn);
    }
    return parlants
      .map((sp) => ({
        sp,
        segons: temps.get(sp) ?? 0,
        pct: total ? ((temps.get(sp) ?? 0) / total) * 100 : 0,
        mostra: mostra.get(sp) ?? millor.get(sp) ?? null,
      }))
      .sort((a, b) => b.segons - a.segons);
  }, [ple.transcripcio, parlants]);

  // Amb regidors antics també es poden atribuir plens antics (el selector té en compte la data)
  const senseRegidors = grupsCarregats && index.regidors.length === 0;
  const pct = parlants.length ? (identificats / parlants.length) * 100 : 0;
  const llista = tots ? info : info.slice(0, MAX_PARLANTS_PLEGAT);

  return (
    <section aria-labelledby="ple-identificacio-titol" className="bg-surface border border-border rounded-card shadow-card">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        aria-controls="ple-identificacio-cos"
        className="w-full flex items-center gap-8 px-14 py-10 text-left min-h-[44px]"
      >
        <UserCheck size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="ple-identificacio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
          Qui parla
        </h3>
        <span className={`text-[11px] font-semibold tabular-nums ${identificats === parlants.length ? "text-emerald-700" : "text-text-secondary"}`}>
          {identificats}/{parlants.length}
        </span>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <div id="ple-identificacio-cos" className="px-14 pb-12 space-y-12">
          <div className="space-y-5">
            <p className="text-[12px] text-text-secondary" aria-live="polite">
              <strong className="font-semibold text-text-primary tabular-nums">{identificats} de {parlants.length}</strong> parlants identificats
            </p>
            <BarraProgres value={pct} label="Parlants identificats" barCls="bg-emerald-500" height={6} />
          </div>

          {senseRegidors ? (
            <div className="rounded-small border border-dashed border-slate-300 bg-background px-12 py-10 space-y-8">
              <p className="text-[12px] text-text-secondary leading-relaxed">
                Per assignar cada veu a una persona, primer dona d&apos;alta els grups i els regidors del consistori.
              </p>
              <Link
                href={`${basePath}/plens/grups`}
                className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-brand text-white text-[12px] font-semibold hover:bg-brand-hover transition-colors"
              >
                <UserPlus size={13} aria-hidden /> Grups municipals
              </Link>
            </div>
          ) : (
            <p className="text-[11px] text-text-tertiary leading-relaxed">
              Escolta una mostra de cada veu i tria qui és. Si algun torn està mal atribuït, corregeix-lo amb «Selecciona».
            </p>
          )}

          <ul className="space-y-8">
            {llista.map((s) => (
              <ParlantFila key={s.sp} ple={ple} speaker={s.sp} pct={s.pct} mostra={s.mostra} index={index} dataRef={dataRef} senseRegidors={senseRegidors} onEscolta={onEscolta} />
            ))}
          </ul>
          {info.length > MAX_PARLANTS_PLEGAT && (
            <button type="button" onClick={() => setTots((v) => !v)} className="w-full h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background">
              {tots ? "Mostra'n menys" : `Mostra'ls tots (${info.length})`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function ParlantFila({
  ple,
  speaker,
  pct,
  mostra,
  index,
  dataRef,
  senseRegidors,
  onEscolta,
}: {
  ple: PleDetall;
  speaker: string;
  pct: number;
  mostra: PleTorn | null;
  index: GrupsIndex;
  dataRef: Date | null;
  senseRegidors: boolean;
  onEscolta: (s: number) => void;
}) {
  const { success: toastOk, error: toastError } = useToast();
  const { editar, assignar } = usePlensMutacions();
  const [editant, setEditant] = useState(false);
  const [valor, setValor] = useState("");
  const regidorId = ple.parlantsRegidors[speaker];
  const regidor = regidorId ? index.regidorPerId.get(regidorId) : undefined;
  const etiqueta = nomParlant(speaker, {});
  const nomLliure = nomParlant(speaker, ple.parlants);

  async function desaNom() {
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

  async function assigna(v: ValorRegidor) {
    try {
      await assignar.mutateAsync({ id: ple.id, parlantsRegidors: { [speaker]: v || null } });
      const r = v ? index.regidorPerId.get(v) : undefined;
      toastOk(r ? `${etiqueta} és ${r.nom}` : `${etiqueta} ja no té regidor assignat`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar l'assignació");
    }
  }

  return (
    <li className={`rounded-small border px-10 py-8 space-y-6 ${regidor ? "border-border bg-surface" : "border-border bg-background/60"}`}>
      <div className="flex items-center gap-8">
        <AvatarParlant speaker={speaker} nom={etiqueta} size={24} />
        <span className="flex-1 min-w-0">
          <span className="block text-[12px] font-semibold text-text-primary truncate">
            {etiqueta}
            {!regidor && nomLliure !== etiqueta && <span className="font-normal text-text-secondary"> · {nomLliure}</span>}
          </span>
          <span className="block text-[11px] text-text-tertiary tabular-nums">{Math.round(pct)}% del temps</span>
        </span>
        {mostra && (
          <button
            type="button"
            onClick={() => onEscolta(mostra.start)}
            className="inline-flex items-center gap-4 h-[32px] px-8 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light transition-colors shrink-0"
            aria-label={`Escolta ${etiqueta} (${formatTemps(mostra.start)})`}
          >
            <Play size={12} className="fill-current" aria-hidden /> Escolta
          </button>
        )}
      </div>
      {mostra && (
        <p className="text-[12px] italic text-text-secondary leading-snug line-clamp-2 break-words">
          «{mostra.text.length > 160 ? `${mostra.text.slice(0, 160).trimEnd()}…` : mostra.text}»
        </p>
      )}
      {editant ? (
        <form
          className="flex items-center gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            desaNom();
          }}
        >
          <label className="flex-1 min-w-0">
            <span className="sr-only">Nom de {etiqueta}</span>
            <input
              autoFocus
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setEditant(false)}
              placeholder={etiqueta}
              maxLength={80}
              className={`${controlCls} h-[32px]`}
            />
          </label>
          <IconButton label="Desa el nom" type="submit" disabled={editar.isPending} size={32} className="text-brand">
            {editar.isPending ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
          </IconButton>
          <IconButton label="Cancel·la" onClick={() => setEditant(false)} size={32}>
            <X size={14} />
          </IconButton>
        </form>
      ) : (
        <div className="flex items-center gap-4">
          {!senseRegidors && (
            <div className="flex-1 min-w-0">
              <RegidorPickerButton
                index={index}
                data={dataRef}
                valor={regidor ? regidor.id : undefined}
                block
                align="left"
                label={`Regidor de ${etiqueta}`}
                placeholder="Qui és?"
                disabled={assignar.isPending}
                especials={regidor ? [{ valor: null, label: "Treu l'assignació", hint: "Tornarà a ser un parlant sense identificar" }] : []}
                onTria={assigna}
              />
            </div>
          )}
          {!regidor && (
            <IconButton
              label={`Posa un nom lliure a ${etiqueta}`}
              title="Nom lliure (per a qui no és al consistori)"
              onClick={() => {
                setValor(ple.parlants[speaker] ?? "");
                setEditant(true);
              }}
              size={32}
              className={senseRegidors ? "ml-auto" : ""}
            >
              <Pencil size={13} />
            </IconButton>
          )}
        </div>
      )}
    </li>
  );
}

// ─── Temps de paraula ────────────────────────────────────────────────────────

interface FilaTemps {
  clau: string;
  nom: string;
  detall: string;
  segons: number;
  pct: number;
  torns: number;
  color: string | null;
  speaker: string | null;
  regidor?: Regidor;
  grup?: GrupMunicipal | null;
}

function TempsPanel({
  ple,
  torns,
  index,
  dataRef,
  filtre,
  setFiltre,
}: {
  ple: PleDetall;
  torns: TornEfectiu[];
  index: GrupsIndex;
  dataRef: Date | null;
  filtre: Set<string>;
  setFiltre: React.Dispatch<React.SetStateAction<Set<string>>>;
}) {
  const [obert, setObert] = useState(true);
  const [vista, setVista] = useState<"persones" | "grups">("persones");
  const [tots, setTots] = useState(false);

  const { persones, grups } = useMemo(() => {
    let total = 0;
    const per = new Map<string, FilaTemps>();
    const perGrup = new Map<string, FilaTemps & { membres: Set<string> }>();
    for (const torn of torns) {
      const d = Math.max(0, torn.end - torn.start);
      total += d;
      const regidor = torn.regidorId ? index.regidorPerId.get(torn.regidorId) : undefined;
      const grup = grupDelRegidor(regidor, index, dataRef);
      const clau = regidor ? `r:${regidor.id}` : `s:${torn.speaker ?? "?"}`;
      let f = per.get(clau);
      if (!f) {
        f = {
          clau,
          nom: regidor ? regidor.nom : nomParlant(torn.speaker, ple.parlants),
          detall: regidor ? (grup ? grup.sigles || grup.nom : "Sense grup") : "No identificat",
          segons: 0,
          pct: 0,
          torns: 0,
          color: regidor ? colorDeGrup(grup) : null,
          speaker: torn.speaker,
          regidor,
          grup,
        };
        per.set(clau, f);
      }
      f.segons += d;
      f.torns++;
      const gClau = regidor ? `g:${grup?.id ?? ""}` : "n";
      let g = perGrup.get(gClau);
      if (!g) {
        g = {
          clau: gClau,
          nom: regidor ? (grup ? grup.nom : "Sense grup") : "No identificats",
          detall: "",
          segons: 0,
          pct: 0,
          torns: 0,
          color: regidor ? colorDeGrup(grup) : "#cbd5e1",
          speaker: null,
          grup,
          membres: new Set(),
        };
        perGrup.set(gClau, g);
      }
      g.segons += d;
      g.torns++;
      g.membres.add(clau);
    }
    const fin = <T extends FilaTemps>(arr: T[]) =>
      arr.map((f) => ({ ...f, pct: total ? (f.segons / total) * 100 : 0 })).sort((a, b) => b.segons - a.segons);
    return {
      persones: fin(Array.from(per.values())),
      grups: fin(
        Array.from(perGrup.values()).map((g) => ({
          ...g,
          detall: g.clau === "n" ? `${g.membres.size} ${g.membres.size === 1 ? "veu" : "veus"}` : `${g.membres.size} ${g.membres.size === 1 ? "persona" : "persones"}`,
        })),
      ),
    };
  }, [torns, index, ple.parlants, dataRef]);

  const files = vista === "persones" ? persones : grups;
  const visibles = tots ? files : files.slice(0, 8);
  const commuta = (clau: string) =>
    setFiltre((f) => {
      const n = new Set(f);
      if (n.has(clau)) n.delete(clau);
      else n.add(clau);
      return n;
    });

  return (
    <section aria-labelledby="ple-temps-titol" className="bg-surface border border-border rounded-card shadow-card">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        aria-controls="ple-temps-cos"
        className="w-full flex items-center gap-8 px-14 py-10 text-left min-h-[44px]"
      >
        <Users size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="ple-temps-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
          Temps de paraula
        </h3>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <div id="ple-temps-cos" className="px-8 pb-10">
          <div className="flex items-center gap-8 px-6 pb-8">
            <div className="inline-flex p-2 rounded-small bg-slate-100 border border-border" role="group" aria-label="Agrupa per">
              {(["persones", "grups"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={vista === v}
                  onClick={() => {
                    setVista(v);
                    setTots(false);
                  }}
                  className={`h-[28px] px-10 rounded-[6px] text-[12px] transition-colors ${vista === v ? "bg-surface text-text-primary font-semibold shadow-card" : "text-text-secondary hover:text-text-primary"}`}
                >
                  {v === "persones" ? "Persones" : "Grups"}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-text-tertiary leading-snug">Prem per filtrar</span>
          </div>
          <ul className="space-y-2">
            {visibles.map((f) => {
              const on = filtre.has(f.clau);
              return (
                <li key={f.clau}>
                  <button
                    type="button"
                    onClick={() => commuta(f.clau)}
                    aria-pressed={on}
                    className={`w-full flex items-center gap-8 px-6 py-6 rounded-small text-left transition-colors ${on ? "bg-brand-light ring-1 ring-inset ring-brand/30" : "hover:bg-background"}`}
                  >
                    {vista === "grups" ? (
                      <span className="w-[24px] h-[24px] rounded-small shrink-0" style={{ backgroundColor: f.color ?? "#cbd5e1" }} aria-hidden />
                    ) : f.regidor ? (
                      <AvatarRegidor regidor={f.regidor} grup={f.grup} size={26} />
                    ) : (
                      <AvatarParlant speaker={f.speaker} nom={f.nom} size={26} />
                    )}
                    <span className="flex-1 min-w-0">
                      <span className="flex items-baseline gap-6">
                        <span className="text-[13px] font-semibold text-text-primary truncate">{f.nom}</span>
                        <span className="ml-auto text-[11px] font-semibold tabular-nums text-text-secondary">{Math.round(f.pct)}%</span>
                      </span>
                      <span className="block mt-3 h-[4px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                        {f.color ? (
                          <span className="block h-full rounded-full" style={{ width: `${Math.max(2, f.pct)}%`, backgroundColor: f.color }} />
                        ) : (
                          <span className={`block h-full rounded-full ${colorParlant(f.speaker).dot}`} style={{ width: `${Math.max(2, f.pct)}%` }} />
                        )}
                      </span>
                      <span className="block mt-3 text-[11px] text-text-tertiary tabular-nums truncate">
                        {f.detall} · {formatTemps(f.segons)} · {f.torns} {f.torns === 1 ? "torn" : "torns"}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {files.length > 8 && (
            <button type="button" onClick={() => setTots((v) => !v)} className="w-full mt-4 h-[32px] rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-background">
              {tots ? "Mostra'n menys" : `Mostra'ls tots (${files.length})`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

// ─── Anàlisi amb IA ──────────────────────────────────────────────────────────

/** Avís: hi ha propostes d'anàlisi d'aquest ple a la quarantena. */
function AvisPropostesPendents({ n }: { n: number }) {
  const { basePath } = useMunicipi();
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-10 gap-y-6 rounded-card border border-amber-200 bg-amber-50 px-14 py-10">
      <Hourglass size={15} className="text-amber-700 shrink-0" aria-hidden />
      <p className="flex-1 min-w-[180px] text-[13px] text-amber-900">
        <strong className="font-semibold">{n === 1 ? "1 anàlisi pendent de revisió" : `${n} anàlisis pendents de revisió`}</strong>{" "}
        <span className="text-amber-800">per a aquest ple. No es mostraran fins que algú les accepti.</span>
      </p>
      <Link
        href={`${basePath}/plens/ia`}
        className="inline-flex items-center gap-5 h-[32px] px-10 rounded-small bg-surface border border-amber-200 text-[12px] font-semibold text-amber-900 hover:border-amber-300 hover:bg-white"
      >
        Revisa-les <ArrowRight size={13} aria-hidden />
      </Link>
    </div>
  );
}

/** Panell lateral: accés a l'anàlisi acceptada o com obtenir-ne una. */
function AnalisiLateral({
  ple,
  analisi,
  vistaActiva,
  onObre,
}: {
  ple: PleDetall;
  analisi: AnalisiPle | null;
  vistaActiva: boolean;
  onObre: () => void;
}) {
  if (!analisi) {
    return (
      <section aria-labelledby="ple-analisi-titol" className="rounded-card border border-dashed border-border bg-surface px-14 py-12 space-y-8">
        <div className="flex items-center gap-8">
          <Sparkles size={14} className="text-text-tertiary" aria-hidden />
          <h3 id="ple-analisi-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
            Anàlisi amb IA
          </h3>
        </div>
        <p className="text-[12px] text-text-secondary leading-relaxed">
          Votacions per grup, posicions i arguments, acords, compromisos, to del debat i moments clau, enllaçats al vídeo.
        </p>
        <McpGuia fase="PLE" pleId={ple.id} compacte enllacQuarantena />
      </section>
    );
  }
  const xifres = [
    analisi.punts.length ? plural(analisi.punts.length, "punts") : null,
    analisi.punts.some((p) => p.votacio) || analisi.votacions.length
      ? plural(analisi.punts.filter((p) => p.votacio).length || analisi.votacions.length, "votacions")
      : null,
    analisi.acords.length ? plural(analisi.acords.length, "acords") : null,
    analisi.compromisos.length ? plural(analisi.compromisos.length, "compromisos") : null,
  ].filter(Boolean) as string[];
  return (
    <section aria-labelledby="ple-analisi-titol" className="rounded-card border border-brand/20 bg-brand-light/40 px-14 py-12 space-y-8">
      <div className="flex items-center gap-8">
        <Sparkles size={14} className="text-brand" aria-hidden />
        <h3 id="ple-analisi-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
          Anàlisi amb IA
        </h3>
        {ple.analisiAt && <span className="text-[11px] text-text-tertiary">{tempsRelatiu(ple.analisiAt)}</span>}
      </div>
      {xifres.length > 0 && <p className="text-[12px] text-text-secondary">{xifres.join(" · ")}</p>}
      {analisi.resum && <p className="text-[12px] text-text-primary leading-relaxed line-clamp-4">{analisi.resum}</p>}
      <div className="flex flex-wrap gap-6">
        {!vistaActiva && (
          <ActionButton size="sm" onClick={onObre} className="flex-1 sm:flex-none">
            <Sparkles size={13} aria-hidden /> Obre l&apos;anàlisi
          </ActionButton>
        )}
        <BotoInformePdf ple={ple} className={vistaActiva ? "w-full sm:w-auto" : "flex-1 sm:flex-none"} />
      </div>
    </section>
  );
}

/** Descarrega l'informe PDF complet de l'anàlisi (es genera al servidor). */
function BotoInformePdf({ ple, className = "" }: { ple: PleDetall; className?: string }) {
  const { apiBase } = useMunicipi();
  const { error: toastError } = useToast();
  const [generant, setGenerant] = useState(false);

  async function descarrega() {
    setGenerant(true);
    try {
      const res = await fetch(`${apiBase}/plens/${encodeURIComponent(ple.id)}/informe`);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Error ${res.status}`);
      const blob = await res.blob();
      const nom = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nom ? decodeURIComponent(nom) : "Informe del ple.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut generar l'informe");
    } finally {
      setGenerant(false);
    }
  }

  return (
    <ActionButton size="sm" variant="secondary" onClick={descarrega} loading={generant} className={className}>
      {!generant && <FileDown size={13} aria-hidden />} {generant ? "Generant l'informe..." : "Informe PDF"}
    </ActionButton>
  );
}

/** Capçalera i cos de l'anàlisi acceptada (columna principal del visor). */
function AnalisiPanell({
  ple,
  norm,
  index,
  dataRef,
  onSeek,
}: {
  ple: PleDetall;
  norm: NonNullable<ReturnType<typeof normalitzaAnalisi>>;
  index: GrupsIndex;
  dataRef: Date | null;
  onSeek: (s: number) => void;
}) {
  const { basePath } = useMunicipi();
  const refs: AnalisiRefs = useMemo(() => ({ index, dataRef, basePath, pleId: ple.id, onSeek }), [index, dataRef, basePath, ple.id, onSeek]);
  return (
    <AnalisiRefsProvider value={refs}>
      <div className="space-y-12">
        <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[12px] text-text-secondary">
          <span className="inline-flex items-center gap-4 font-semibold text-emerald-800">
            <Check size={13} aria-hidden /> Anàlisi revisada i acceptada
          </span>
          {ple.analisiAt && <span>{formatDataPle(ple.analisiAt, { day: "numeric", month: "short", year: "numeric" })}</span>}
          <span className="text-text-tertiary">· Generada amb IA: comprova-la al vídeo abans de citar-la.</span>
          <Link href={`${basePath}/plens/ia`} className="sm:ml-auto inline-flex items-center min-h-[32px] font-medium text-brand hover:underline">
            Anàlisi IA i compromisos
          </Link>
        </p>
        <div className="flex justify-end">
          <BotoInformePdf ple={ple} />
        </div>
        <AnalisiPleVista analisi={norm.analisi} v1={norm.v1} idPrefix="ple-ia" scrollCls="scroll-mt-[300px] lg:scroll-mt-[90px]" />
      </div>
    </AnalisiRefsProvider>
  );
}

/** Anàlisi quan no hi ha transcripció visible (es torna a processar, error...): els temps obren el vídeo original. */
function AnalisiSenseVisor({ ple, index, dataRef }: { ple: PleDetall; index: GrupsIndex; dataRef: Date | null }) {
  const norm = useMemo(() => normalitzaAnalisi(ple.analisi), [ple.analisi]);
  const onSeek = useCallback(
    (s: number) => {
      window.open(enllacVideoPle(ple, s), "_blank", "noopener,noreferrer");
    },
    [ple],
  );
  if (!norm) return null;
  return (
    <section aria-labelledby="ple-analisi-sola-titol" className="space-y-10">
      <h3 id="ple-analisi-sola-titol" className="flex items-center gap-6 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
        <Sparkles size={13} className="text-brand" aria-hidden /> Anàlisi amb IA
      </h3>
      <AnalisiPanell ple={ple} norm={norm} index={index} dataRef={dataRef} onSeek={onSeek} />
    </section>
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
