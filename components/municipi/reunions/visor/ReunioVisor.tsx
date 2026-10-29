"use client";

/**
 * Visor de la transcripció d'una reunió: el mateix visor del ple (graella,
 * torns, cerca amb ressaltat, «Segueix», selecció múltiple, menú contextual,
 * «Qui parla» i «Temps de paraula») però amb un reproductor d'ÀUDIO en lloc de
 * YouTube, els torns atribuïts a PARTICIPANTS (regidors, equip o externs) i
 * correccions de text amb bloqueig optimista.
 *
 * Contracte:
 *  - GET/PATCH {api}/reunions/{id}/transcripcio  (TranscripcioReunio · {versio, correccions?, parlants?, segments?})
 *  - GET {api}/reunions/{id}/audio               (stream amb Range)
 *  - GET {api}/reunions/{id}/transcripcio/exportar?format=txt|srt
 *  - POST {api}/reunions/{id}/participants       (persona nova des del selector)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, AudioLines, Ban, Check, ChevronDown, ChevronUp, ChevronsDown, ChevronsUp, Clock, Copy, Cpu, Download, FileText, Languages, Link2,
  ListChecks, Loader2, PenLine, Play, Replace, RotateCcw, Subtitles, TextQuote, Upload, UserCheck, Users, X,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState, Field, IconButton, MenuItem, MenuLabel, Modal, Popover, SearchInput, ToolButton, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { BarraProgres, AvatarParlant, colorParlant, copiaText, formatDataPle, formatMida, tempsRelatiu } from "@/components/municipi/plens/ui";
import { useGrups, useGrupsIndex, type GrupsIndex } from "@/components/municipi/plens/useGrups";
import { TornItem, plega, prefereixMenysMoviment, tornActual, trobaCoincidencies } from "@/components/municipi/plens/PleVisor";
import { MenuContextual, type ItemMenuContextual } from "@/components/altaveu/rapid/TornContextMenu";
import { durClip, hms } from "@/components/altaveu/rapid/utils";
import { formatTemps, nomParlant } from "@/lib/municipi-plens";
import {
  ESTAT_GRAVACIO_LABEL, ESTATS_GRAVACIO_ACTIUS, TIPUS_PARTICIPANT_LABEL, tornsReunio, veusDetectades,
  type GravacioResum, type GrupParlants, type ParticipantInput, type ParticipantReunio, type TornReunio, type TranscripcioReunio,
} from "@/lib/municipi-reunions";
import { AvatarParticipant, COLOR_NEUTRE, colorParticipant, grupDeParticipant, subtitolParticipant } from "./AvatarParticipant";
import { IdentificacioPanel, type ControlMostres } from "./IdentificacioPanel";
import { ParticipantPicker, type ValorParticipant } from "./ParticipantPicker";
import { ModalDreceres, ReproductorAudio, useDreceresAudio, type ReproductorAudioHandle, type TramPista } from "./ReproductorAudio";
import { missatgeError, useReunioApi, useTranscripcioMutacions, useTranscripcioReunio } from "./useTranscripcioReunio";

export interface ReunioVisorProps {
  slug: string;
  reunioId: string;
  gravacio: GravacioResum;
  participants: ParticipantReunio[];
  grups: GrupParlants[];
  potEditar: boolean;
  /** El pare torna a carregar el detall (participants, grups, gravació) */
  onCanvi?: () => void;
  /** Segon inicial (?t=) */
  tInicial?: number | null;
  /** Data de la reunió (grup municipal dels regidors aquell dia) */
  dataReunio?: string | null;
  /** Títol de la reunió (cites i nom accessible del reproductor) */
  titol?: string;
}

export function ReunioVisor(props: ReunioVisorProps) {
  const { gravacio, reunioId, potEditar, onCanvi } = props;
  const actiu = ESTATS_GRAVACIO_ACTIUS.includes(gravacio.estat);
  const completat = gravacio.estat === "COMPLETAT";
  const q = useTranscripcioReunio(reunioId, completat);
  const { data, refetch } = q;

  // La gravació ha canviat al servidor (nova transcripció, correcció d'una altra persona): es recarrega
  const versioLocal = data?.versio;
  useEffect(() => {
    if (completat && versioLocal != null && gravacio.versio > versioLocal) void refetch();
  }, [completat, gravacio.versio, versioLocal, refetch]);

  if (actiu) return <ProcessantReunio reunioId={reunioId} gravacio={gravacio} potEditar={potEditar} onCanvi={onCanvi} />;
  if (gravacio.estat === "ERROR" || gravacio.estat === "CANCELLAT") return <ErrorReunio reunioId={reunioId} gravacio={gravacio} potEditar={potEditar} onCanvi={onCanvi} />;
  if (!completat) {
    return (
      <EmptyState
        className="border border-dashed border-border rounded-card bg-surface"
        icon={<AudioLines size={20} />}
        title={gravacio.estat === "PUJAT" ? "L'àudio és a punt per transcriure" : "Encara no hi ha cap transcripció"}
        text={
          gravacio.estat === "PUJAT"
            ? "Quan es transcrigui, aquí hi veuràs qui parla i què diu, sincronitzat amb l'àudio."
            : "Adjunta l'àudio de la reunió i Clio el transcriurà separant les veus."
        }
      />
    );
  }
  if (q.isLoading) return <VisorSkeleton />;
  if (q.isError || !data) {
    return (
      <EmptyState
        className="border border-border rounded-card bg-surface"
        icon={<AlertTriangle size={20} className="text-red-500" />}
        title="No s'ha pogut carregar la transcripció"
        text={q.error instanceof Error ? q.error.message : undefined}
        action={
          <ActionButton variant="secondary" size="sm" onClick={() => refetch()} loading={q.isFetching}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        }
      />
    );
  }
  if (!data.transcripcio || data.transcripcio.segments.length === 0) {
    return (
      <EmptyState
        className="border border-dashed border-border rounded-card bg-surface"
        icon={<FileText size={20} />}
        title="La transcripció és buida"
        text="L'àudio s'ha processat però no s'hi ha detectat veu. Comprova que el fitxer tingui so."
      />
    );
  }
  return <Visor {...props} dades={data} />;
}

function VisorSkeleton() {
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-16" aria-busy="true" aria-label="Carregant la transcripció">
      <div className="h-[420px] bg-surface border border-border rounded-card animate-pulse motion-reduce:animate-none" />
      <div className="space-y-12">
        <div className="h-[120px] bg-surface border border-border rounded-card animate-pulse motion-reduce:animate-none" />
        <div className="h-[160px] bg-surface border border-border rounded-card animate-pulse motion-reduce:animate-none" />
      </div>
    </div>
  );
}

// ─── En procés i error ───────────────────────────────────────────────────────

const PASSOS = [
  { id: "PUJAT", label: "Pujada", icon: Upload },
  { id: "PREPARANT", label: "Preparació", icon: AudioLines },
  { id: "ENVIAT", label: "GPU", icon: Cpu },
  { id: "TRANSCRIVINT", label: "Transcripció", icon: Languages },
  { id: "COMPLETAT", label: "Fet", icon: Check },
] as const;

function ProcessantReunio({ reunioId, gravacio, potEditar, onCanvi }: { reunioId: string; gravacio: GravacioResum; potEditar: boolean; onCanvi?: () => void }) {
  const { success: toastOk, error: toastError } = useToast();
  const { accio } = useTranscripcioMutacions(reunioId);
  const enCua = gravacio.estat === "PENDENT";
  // A la cua la pujada ja és feta: el pas actual és la preparació (en espera)
  const actual = enCua ? 1 : PASSOS.findIndex((p) => p.id === gravacio.estat);
  const [confirma, setConfirma] = useState(false);

  async function cancella() {
    try {
      await accio.mutateAsync("cancellar");
      setConfirma(false);
      toastOk("Transcripció cancel·lada");
      onCanvi?.();
    } catch (e) {
      toastError(missatgeError(e, "No s'ha pogut cancel·lar"));
    }
  }

  return (
    <section aria-labelledby="reunio-proces-titol" className="bg-surface border border-border rounded-card shadow-card p-16 sm:p-24 space-y-20">
      <div className="flex flex-wrap items-start gap-12">
        <span className="w-[44px] h-[44px] rounded-card bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
          {enCua ? <Clock size={20} aria-hidden /> : <Loader2 size={20} className="animate-spin motion-reduce:animate-none" aria-hidden />}
        </span>
        <div className="flex-1 min-w-[200px]">
          <h3 id="reunio-proces-titol" className="text-[16px] font-bold text-text-primary">
            {enCua ? "A la cua, esperant torn" : "S'està transcrivint la reunió"}
          </h3>
          <p className="text-[13px] text-text-secondary mt-2" aria-live="polite">
            {gravacio.fase || ESTAT_GRAVACIO_LABEL[gravacio.estat]}
            {gravacio.iniciatAt && !enCua && <span className="text-text-tertiary"> · iniciat {tempsRelatiu(gravacio.iniciatAt)}</span>}
          </p>
        </div>
        {!enCua && <span className="text-[28px] font-bold tabular-nums text-text-primary leading-none">{Math.round(gravacio.progres)}%</span>}
      </div>

      <BarraProgres value={gravacio.progres} label="Progrés de la transcripció" barCls="bg-indigo-500" height={10} indeterminate={enCua} />

      <ol className="grid grid-cols-5 gap-4" aria-label="Fases del processament">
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
                  {fet ? (
                    <Check size={15} aria-hidden />
                  ) : ara ? (
                    enCua ? <Clock size={14} aria-hidden /> : <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <p.icon size={14} aria-hidden />
                  )}
                </span>
              </span>
              <span className={`text-[10px] sm:text-[12px] ${ara ? "font-semibold text-indigo-700" : fet ? "text-text-primary" : "text-text-tertiary"}`}>
                {p.label}
                <span className="sr-only">{fet ? " (feta)" : ara ? " (en curs)" : " (pendent)"}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center gap-8 pt-4 border-t border-border">
        <p className="text-[12px] text-text-tertiary flex-1 min-w-[200px] pt-10">
          Pots tancar aquesta pàgina: la transcripció continua al servidor i apareixerà aquí quan estigui llesta.
        </p>
        {potEditar && (
          <ActionButton variant="ghost" size="sm" onClick={() => setConfirma(true)} className="mt-10">
            <Ban size={13} aria-hidden /> Cancel·la
          </ActionButton>
        )}
      </div>
      <Modal open={confirma} onClose={() => setConfirma(false)} title="Cancel·lar la transcripció?" width={420}>
        <p className="text-[13px] text-text-secondary leading-relaxed">L&apos;àudio es conserva i la podràs tornar a llançar més endavant.</p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-16">
          <ActionButton variant="secondary" onClick={() => setConfirma(false)}>
            Continua
          </ActionButton>
          <ActionButton variant="danger" onClick={cancella} loading={accio.isPending}>
            {!accio.isPending && <Ban size={14} aria-hidden />} Cancel·la-la
          </ActionButton>
        </div>
      </Modal>
    </section>
  );
}

function ErrorReunio({ reunioId, gravacio, potEditar, onCanvi }: { reunioId: string; gravacio: GravacioResum; potEditar: boolean; onCanvi?: () => void }) {
  const { success: toastOk, error: toastError } = useToast();
  const { accio } = useTranscripcioMutacions(reunioId);
  const cancellat = gravacio.estat === "CANCELLAT";

  async function reintenta() {
    try {
      await accio.mutateAsync("reintentar");
      toastOk("Tornat a posar a la cua");
      onCanvi?.();
    } catch (e) {
      toastError(missatgeError(e, "No s'ha pogut reintentar"));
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
            {cancellat ? "S'ha cancel·lat la transcripció" : "No s'ha pogut transcriure la reunió"}
          </h3>
          {gravacio.error && <p className="text-[13px] text-red-800/90 leading-relaxed break-words">{gravacio.error}</p>}
          {potEditar ? (
            <ActionButton variant={cancellat ? "primary" : "secondary"} size="sm" onClick={reintenta} loading={accio.isPending} className="mt-4">
              {!accio.isPending && <RotateCcw size={13} aria-hidden />} Torna-ho a provar
            </ActionButton>
          ) : (
            <p className="text-[12px] text-text-secondary">Demana a algú amb permís d&apos;edició que ho torni a provar.</p>
          )}
        </div>
      </div>
    </section>
  );
}

// ─── Filtres i claus ─────────────────────────────────────────────────────────

/**
 * Clau d'un torn per filtrar i agrupar:
 *   p:{participantId} · s:{speaker} · b:{grupId|""} (filtre per bloc) · n (no identificats)
 */
function clauTorn(torn: TornReunio, perId: Map<string, ParticipantReunio>): string {
  return torn.participantId && perId.has(torn.participantId) ? `p:${torn.participantId}` : `s:${torn.speaker ?? "?"}`;
}

function coincideixFiltre(torn: TornReunio, filtre: Set<string>, perId: Map<string, ParticipantReunio>): boolean {
  if (filtre.size === 0) return true;
  const p = torn.participantId ? perId.get(torn.participantId) : undefined;
  if (filtre.has(p ? `p:${p.id}` : `s:${torn.speaker ?? "?"}`)) return true;
  if (!p) return filtre.has("n");
  return filtre.has(`b:${p.grupParlantsId ?? ""}`);
}

function etiquetaFiltre(clau: string, perId: Map<string, ParticipantReunio>, grupPerId: Map<string, GrupParlants>): string {
  if (clau === "n") return "No identificats";
  const v = clau.slice(2);
  if (clau.startsWith("p:")) return perId.get(v)?.nom ?? "Participant";
  if (clau.startsWith("b:")) return grupPerId.get(v)?.nom ?? "Sense bloc";
  return nomParlant(v === "?" ? null : v, {});
}

/** Expressió per comptar les coincidències d'una substitució (paraula sencera i majúscules, com al servidor). */
function regexSubstitucio(cerca: string, paraulaSencera: boolean): RegExp | null {
  const c = cerca.trim();
  if (!c) return null;
  const esc = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try {
    return new RegExp(paraulaSencera ? `(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])` : esc, "gu");
  } catch {
    return new RegExp(esc, "g");
  }
}

// ─── Visor ───────────────────────────────────────────────────────────────────

function Visor({
  reunioId,
  gravacio,
  participants: participantsProp,
  grups,
  potEditar,
  onCanvi,
  tInicial,
  dataReunio,
  titol,
  dades,
}: ReunioVisorProps & { dades: TranscripcioReunio }) {
  const t = dades.transcripcio!;
  const { clioUser } = useMunicipi();
  const { success: toastOk, error: toastError } = useToast();
  const api = useReunioApi(reunioId);
  const { patch, creaParticipant } = useTranscripcioMutacions(reunioId);
  const grupsQ = useGrups();
  const index = useGrupsIndex(grupsQ.data);
  const dataRef = useMemo(() => (dataReunio ? new Date(dataReunio) : null), [dataReunio]);
  const playerRef = useRef<ReproductorAudioHandle>(null);
  const cercaRef = useRef<HTMLInputElement>(null);

  // Participants creats des del selector: es veuen de seguida, abans que el pare torni a carregar
  const [extres, setExtres] = useState<ParticipantReunio[]>([]);
  const participants = useMemo(() => {
    const ids = new Set(participantsProp.map((p) => p.id));
    return [...participantsProp, ...extres.filter((p) => !ids.has(p.id))];
  }, [participantsProp, extres]);
  const perId = useMemo(() => new Map(participants.map((p) => [p.id, p])), [participants]);
  const grupPerId = useMemo(() => new Map(grups.map((g) => [g.id, g])), [grups]);

  const [temps, setTemps] = useState(0);
  const [reproduint, setReproduint] = useState(false);
  const [segueix, setSegueix] = useState(true);
  const [compacte, setCompacte] = useState(false);
  const [dreceres, setDreceres] = useState(false);
  const [clip, setClip] = useState<{ inici: number; fi: number } | null>(null);
  const [filtre, setFiltre] = useState<Set<string>>(new Set());
  const [vistaTemps, setVistaTemps] = useState<"persones" | "blocs">("persones");
  const [cerca, setCerca] = useState("");
  const [matchActual, setMatchActual] = useState(0);
  const [destacat, setDestacat] = useState(-1);
  const [modeSeleccio, setModeSeleccio] = useState(false);
  const [seleccio, setSeleccio] = useState<Set<number>>(new Set());
  const ancora = useRef<number | null>(null);
  const [editant, setEditant] = useState<number | null>(null);
  const [substitueix, setSubstitueix] = useState(false);
  const [menu, setMenu] = useState<{ idx: number; x: number; y: number; variant: "popover" | "sheet"; seleccio: string | null } | null>(null);

  const torns = useMemo(() => tornsReunio(t, dades.parlantsParticipants, dades.segmentsParticipants), [t, dades.parlantsParticipants, dades.segmentsParticipants]);
  const veus = useMemo(() => veusDetectades(t.segments), [t.segments]);
  const ambCorreccions = Object.keys(dades.segmentsParticipants).length > 0;
  const mostraParlant = t.diaritzat || ambCorreccions || Object.keys(dades.parlantsParticipants).length > 0;
  const q = plega(cerca.trim());
  const durada = gravacio.duradaSegons || (t.segments.length ? t.segments[t.segments.length - 1].end : 0);
  const audioSrc = `${api}/audio`;
  const titolVisible = titol || "Reunió";

  const actiu = useMemo(() => tornActual(torns, temps), [torns, temps]);
  const participantDe = useCallback((torn: TornReunio) => (torn.participantId ? perId.get(torn.participantId) : undefined), [perId]);
  const nomDe = useCallback((torn: TornReunio) => participantDe(torn)?.nom ?? nomParlant(torn.speaker, {}), [participantDe]);

  const visibles = useMemo(
    () => torns.map((torn, idx) => ({ torn, idx })).filter(({ torn }) => coincideixFiltre(torn, filtre, perId)),
    [torns, filtre, perId],
  );

  // Els torns es reagrupen després de cada assignació: la selecció per índex deixa de valer
  useEffect(() => {
    setSeleccio(new Set());
    ancora.current = null;
  }, [torns]);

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

  useEffect(() => {
    if (!total) return;
    document.getElementById(`ple-match-${matchActual}`)?.scrollIntoView({ block: "center", behavior: prefereixMenysMoviment() ? "auto" : "smooth" });
  }, [matchActual, total]);

  // «Segueix l'àudio»: manté el torn que sona a la vista (no durant una mostra de veu)
  useEffect(() => {
    if (!segueix || !reproduint || actiu < 0 || clip || editant != null) return;
    document.getElementById(`ple-torn-${actiu}`)?.scrollIntoView({ block: "center", behavior: prefereixMenysMoviment() ? "auto" : "smooth" });
  }, [actiu, segueix, reproduint, clip, editant]);

  const salta = useCallback((s: number) => {
    playerRef.current?.seek(s);
    setTemps(s);
  }, []);

  // Enllaç directe a un moment (?t=segons)
  const tGestionat = useRef<number | null>(null);
  useEffect(() => {
    if (tInicial == null || tGestionat.current === tInicial || torns.length === 0) return;
    tGestionat.current = tInicial;
    if (!Number.isFinite(tInicial) || tInicial < 0) return;
    const idx = Math.max(0, tornActual(torns, tInicial, Number.POSITIVE_INFINITY));
    setFiltre(new Set());
    setDestacat(idx);
    playerRef.current?.seek(tInicial, { play: false });
    setTemps(tInicial);
    requestAnimationFrame(() => document.getElementById(`ple-torn-${idx}`)?.scrollIntoView({ block: "center", behavior: "auto" }));
  }, [tInicial, torns]);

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
  const activaRef = useRef<(idx: number, shift: boolean) => void>(() => {});
  activaRef.current = (idx, shift) => {
    if (editant === idx) return;
    if (modeSeleccio) commutaSeleccio(idx, shift);
    else salta(torns[idx].start);
  };
  const commutaRef = useRef(commutaSeleccio);
  commutaRef.current = commutaSeleccio;
  const onActiva = useCallback((idx: number, shift: boolean) => activaRef.current(idx, shift), []);
  const onCommuta = useCallback((idx: number, shift: boolean) => commutaRef.current(idx, shift), []);
  const onMenu = useCallback((idx: number, x: number, y: number, variant: "popover" | "sheet", seleccio: string | null) => setMenu({ idx, x, y, variant, seleccio }), []);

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

  const persones = useMemo(() => {
    const m = new Map<string, { clau: string; nom: string; n: number; color: string; speaker: string | null }>();
    for (const { torn } of visibles) {
      const clau = clauTorn(torn, perId);
      const e = m.get(clau);
      if (e) e.n++;
      else {
        const p = participantDe(torn);
        m.set(clau, { clau, nom: nomDe(torn), n: 1, color: p ? colorParticipant(p, index, null, dataRef) : "", speaker: torn.speaker });
      }
    }
    return Array.from(m.values()).sort((a, b) => b.n - a.n);
  }, [visibles, perId, participantDe, nomDe, index, dataRef]);

  const seleccionaDe = (clau: string) => {
    setModeSeleccio(true);
    setSeleccio(new Set(visibles.filter(({ torn }) => clauTorn(torn, perId) === clau).map((v) => v.idx)));
    ancora.current = null;
  };

  // ── Desar ──
  const creaPersona = useCallback(
    async (input: ParticipantInput) => {
      try {
        const p = await creaParticipant.mutateAsync(input);
        setExtres((xs) => [...xs.filter((x) => x.id !== p.id), p]);
        onCanvi?.();
        if (!participantsProp.some((x) => x.id === p.id)) toastOk(`${p.nom} s'ha afegit als participants`);
        return p;
      } catch (e) {
        toastError(missatgeError(e, "No s'ha pogut afegir la persona"));
        throw e;
      }
    },
    [creaParticipant, onCanvi, participantsProp, toastOk, toastError],
  );

  async function assignaSeleccio(valor: ValorParticipant) {
    if (valor === null) return;
    const triats = Array.from(seleccio).filter((i) => torns[i]);
    if (!triats.length) return;
    const indexs = triats.flatMap((i) => torns[i].segments);
    const n = triats.length;
    const nom = valor ? perId.get(valor)?.nom ?? "la persona triada" : "";
    try {
      await patch.mutateAsync({ segments: Object.fromEntries(indexs.map((i) => [String(i), valor])) });
      toastOk(`${valor ? `Assignats a ${nom}` : "Marcats com a no identificats"}: ${n} ${n === 1 ? "torn" : "torns"}`);
      surtSeleccio();
    } catch (e) {
      toastError(missatgeError(e, "No s'ha pogut desar l'assignació"));
    }
  }

  const assignaVeu = useCallback(
    async (speaker: string, v: ValorParticipant) => {
      const etiqueta = nomParlant(speaker, {});
      try {
        await patch.mutateAsync({ parlants: { [speaker]: v || null } });
        const p = v ? perId.get(v) : undefined;
        toastOk(p ? `${etiqueta} és ${p.nom}` : `${etiqueta} ja no té ningú assignat`);
      } catch (e) {
        toastError(missatgeError(e, "No s'ha pogut desar l'assignació"));
      }
    },
    [patch, perId, toastOk, toastError],
  );

  async function desaText(idx: number, canvis: Array<{ segment: number; abans: string; ara: string }>) {
    if (!canvis.length) {
      setEditant(null);
      return;
    }
    try {
      await patch.mutateAsync({ correccions: canvis.map((c) => ({ tipus: "TEXT" as const, segment: c.segment, textOriginal: c.abans, textNou: c.ara })) });
      setEditant(null);
      toastOk(canvis.length === 1 ? "Text corregit" : `Text corregit en ${canvis.length} fragments`);
      requestAnimationFrame(() => document.getElementById(`ple-torn-${idx}`)?.focus());
    } catch (e) {
      toastError(missatgeError(e, "No s'ha pogut desar la correcció"));
    }
  }

  // ── Menú contextual ──
  async function copia(text: string, ok: string) {
    if (await copiaText(text)) toastOk(ok);
    else toastError("No s'ha pogut copiar");
  }

  function itemsMenu(idx: number, sel: string | null): ItemMenuContextual[][] {
    const torn = torns[idx];
    const p = participantDe(torn);
    const g = grupDeParticipant(p, index, dataRef);
    const text = sel?.trim() || torn.text;
    const dataText = formatDataPle(dataReunio ?? null);
    const qui = p ? `${p.nom}${g ? ` (${g.sigles || g.nom})` : p.entitat ? ` (${p.entitat})` : ""}` : nomDe(torn);
    const cita = `«${text}» — ${qui}${dataText ? `, reunió del ${dataText}` : ""}`;
    const enllac =
      typeof window !== "undefined"
        ? (() => {
            const u = new URL(window.location.href);
            u.searchParams.set("vista", "reunio");
            u.searchParams.set("t", String(Math.floor(torn.start)));
            return u.toString();
          })()
        : "";
    return [
      [{ key: "play", label: "Reprodueix des d'aquí", icon: Play, destacat: true, onClick: () => salta(torn.start), disabled: !gravacio.audioDisponible }],
      [
        { key: "text", label: sel ? "Copia la selecció" : "Copia el text", icon: Copy, onClick: () => void copia(text, "Text copiat") },
        { key: "cita", label: "Copia com a cita", icon: TextQuote, onClick: () => void copia(cita, "Cita copiada") },
        { key: "enllac", label: "Copia l'enllaç a aquest moment", icon: Link2, onClick: () => void copia(enllac, "Enllaç copiat") },
      ],
      potEditar
        ? [
            { key: "corregeix", label: "Corregeix el text…", icon: PenLine, onClick: () => setEditant(idx) },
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

  function capcaleraMenu(idx: number, variant: "popover" | "sheet", sel: string | null) {
    const torn = torns[idx];
    const p = participantDe(torn);
    const sub = p ? subtitolParticipant(p, index, dataRef) : "";
    const sheet = variant === "sheet";
    return (
      <div className="min-w-0">
        <p className={`${sheet ? "text-[15px]" : "text-[12px]"} font-medium text-text-primary truncate`}>
          {nomDe(torn)}
          {sub && <span className="font-normal text-text-tertiary"> · {sub.split(" · ")[0]}</span>}
        </p>
        <p className={`${sheet ? "text-[12px]" : "text-[11px]"} font-mono tabular-nums text-text-tertiary`}>
          {hms(torn.start)} – {hms(torn.end)} · {durClip(torn.end - torn.start)}
        </p>
        {sheet && <p className="mt-8 text-[13px] text-text-secondary leading-snug line-clamp-2">{sel ?? torn.text}</p>}
      </div>
    );
  }

  // ── Pista de parlants i «qui parla ara» ──
  const pista = useMemo<TramPista[]>(
    () =>
      torns.map((torn) => {
        const p = participantDe(torn);
        const color =
          vistaTemps === "persones"
            ? colorParticipant(p, index, torn.speaker, dataRef)
            : p?.grupParlantsId
              ? grupPerId.get(p.grupParlantsId)?.color ?? COLOR_NEUTRE
              : COLOR_NEUTRE;
        return { inici: torn.start, fi: torn.end, color, atenuat: filtre.size > 0 && !coincideixFiltre(torn, filtre, perId) };
      }),
    [torns, participantDe, vistaTemps, index, dataRef, grupPerId, filtre, perId],
  );
  const nomEn = useCallback(
    (s: number) => {
      const i = tornActual(torns, s);
      return i >= 0 ? nomDe(torns[i]) : null;
    },
    [torns, nomDe],
  );

  const tornActiu = actiu >= 0 ? torns[actiu] : null;
  const participantActiu = tornActiu ? participantDe(tornActiu) : undefined;
  const barraBottom = clioUser ? "bottom-[68px] lg:bottom-16" : "bottom-12";

  const mostres: ControlMostres = useMemo(
    () => ({
      clip,
      temps,
      disponible: gravacio.audioDisponible,
      play: (inici, fi) => playerRef.current?.playClip(inici, fi),
      stop: () => playerRef.current?.stopClip(),
    }),
    [clip, temps, gravacio.audioDisponible],
  );

  // ── Dreceres ──
  const vesATorn = (i: number) => {
    const torn = torns[i];
    if (!torn) return;
    salta(torn.start);
    document.getElementById(`ple-torn-${i}`)?.scrollIntoView({ block: "center", behavior: prefereixMenysMoviment() ? "auto" : "smooth" });
  };
  const seguentDesDe = () => {
    const i = torns.findIndex((x) => x.start > temps + 0.3);
    return i < 0 ? torns.length - 1 : i;
  };
  useDreceresAudio(gravacio.audioDisponible, {
    toggle: () => playerRef.current?.toggle(),
    salta: (d) => {
      const ara = playerRef.current?.getTime() ?? temps;
      playerRef.current?.seek(Math.max(0, Math.min(durada || Infinity, ara + d)), { play: reproduint });
    },
    tornAnterior: () => vesATorn(actiu > 0 ? actiu - 1 : Math.max(0, seguentDesDe() - 1)),
    tornSeguent: () => vesATorn(actiu >= 0 ? Math.min(torns.length - 1, actiu + 1) : seguentDesDe()),
    velocitat: (pas) => playerRef.current?.canviaVelocitat(pas),
    segueix: () => setSegueix((s) => !s),
    cerca: () => cercaRef.current?.focus(),
    ajuda: () => setDreceres(true),
  });

  const textComplet = useCallback(
    () => torns.map((torn) => `[${formatTemps(torn.start)}] ${nomDe(torn)}:\n${torn.text}`).join("\n\n"),
    [torns, nomDe],
  );

  return (
    <div className="flex flex-col gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr] lg:gap-x-20 lg:gap-y-12 lg:items-start">
      {/* Reproductor: enganxat a dalt a mòbil; columna dreta a escriptori */}
      <div className="sticky top-[52px] lg:top-[68px] z-20 lg:col-start-2 lg:row-start-1 -mx-16 sm:mx-0">
        <div className="bg-surface sm:rounded-card border-y sm:border border-border shadow-card-md overflow-hidden">
          {gravacio.audioDisponible ? (
            <ReproductorAudio
              ref={playerRef}
              src={audioSrc}
              durada={durada}
              titol={titolVisible}
              onTime={setTemps}
              onPlayingChange={setReproduint}
              onClipChange={setClip}
              pista={pista}
              nomEn={nomEn}
              compacte={compacte}
              onDreceres={() => setDreceres(true)}
            >
              <FranjaActual
                temps={temps}
                tornActiu={tornActiu}
                participant={participantActiu}
                index={index}
                dataRef={dataRef}
                reproduint={reproduint}
                segueix={segueix}
                setSegueix={setSegueix}
                compacte={compacte}
                setCompacte={setCompacte}
              />
            </ReproductorAudio>
          ) : (
            <p className="flex items-start gap-8 px-12 py-12 text-[12px] text-text-secondary leading-relaxed">
              <AudioLines size={14} className="mt-[1px] text-text-tertiary shrink-0" aria-hidden />
              L&apos;àudio d&apos;aquesta reunió ja no es conserva al servidor. La transcripció es manté.
            </p>
          )}
        </div>
      </div>

      {/* Panells laterals */}
      <div className="space-y-12 lg:col-start-2 lg:row-start-2 lg:self-start">
        {potEditar && t.diaritzat && veus.length > 0 && (
          <IdentificacioPanel
            veus={veus}
            parlantsParticipants={dades.parlantsParticipants}
            participants={participants}
            index={index}
            dataRef={dataRef}
            mostres={mostres}
            onAssigna={assignaVeu}
            onCrea={creaPersona}
            desant={patch.isPending}
          />
        )}
        {mostraParlant && (
          <TempsPanelReunio
            torns={torns}
            perId={perId}
            grups={grups}
            index={index}
            dataRef={dataRef}
            filtre={filtre}
            setFiltre={setFiltre}
            vista={vistaTemps}
            setVista={setVistaTemps}
          />
        )}
        <AudioPanelReunio api={api} gravacio={gravacio} durada={durada} onCopia={() => void copia(textComplet(), "Transcripció copiada")} />
      </div>

      {/* Columna principal: transcripció */}
      <div className="lg:col-start-1 lg:row-start-1 lg:row-span-2 min-w-0 space-y-12">
        <section aria-labelledby="reunio-transcripcio-titol" className="min-w-0 bg-surface border border-border rounded-card shadow-card">
          <div className="flex flex-wrap items-center gap-8 px-12 sm:px-16 py-10 border-b border-border">
            <h3 id="reunio-transcripcio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">
              Transcripció <span className="tabular-nums font-semibold normal-case tracking-normal text-text-tertiary">· {torns.length} torns</span>
            </h3>
            {potEditar && !modeSeleccio && (
              <ToolButton onClick={() => setModeSeleccio(true)} title="Selecciona torns per assignar-los a una persona">
                <ListChecks size={14} aria-hidden /> Selecciona
              </ToolButton>
            )}
            <div className="flex items-center gap-4 w-full sm:w-auto">
              <SearchInput
                ref={cercaRef}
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
                aria-describedby="reunio-cerca-recompte"
              />
              {q.length >= 2 && (
                <>
                  <span id="reunio-cerca-recompte" className="text-[12px] tabular-nums text-text-secondary whitespace-nowrap min-w-[44px] text-center" aria-live="polite">
                    {total ? `${matchActual + 1} / ${total}` : "0"}
                  </span>
                  <IconButton label="Coincidència anterior" onClick={() => mouMatch(-1)} disabled={!total} size={30}>
                    <ChevronUp size={15} />
                  </IconButton>
                  <IconButton label="Coincidència següent" onClick={() => mouMatch(1)} disabled={!total} size={30}>
                    <ChevronDown size={15} />
                  </IconButton>
                  {potEditar && (
                    <IconButton label="Substitueix a tota la transcripció" onClick={() => setSubstitueix(true)} size={30}>
                      <Replace size={15} />
                    </IconButton>
                  )}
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
                          <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${colorParlant(p.speaker).dot}`} aria-hidden />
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
                const nom = etiquetaFiltre(k, perId, grupPerId);
                return (
                  <span key={k} className="inline-flex items-center gap-4 pl-8 pr-2 py-[1px] rounded-pill border border-border bg-surface text-[11px] font-semibold text-text-primary">
                    {nom}
                    <button
                      type="button"
                      aria-label={`Treu el filtre de ${nom}`}
                      className="w-[18px] h-[18px] inline-flex items-center justify-center rounded-full hover:bg-black/5"
                      onClick={() =>
                        setFiltre((f) => {
                          const n = new Set(f);
                          n.delete(k);
                          return n;
                        })
                      }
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
                const p = participantDe(torn);
                return (
                  <TornItem
                    key={`${idx}-${torn.segments[0]}`}
                    idx={idx}
                    torn={torn}
                    nom={nomDe(torn)}
                    avatar={<AvatarParticipant participant={p} index={index} speaker={torn.speaker} nom={nomDe(torn)} dataRef={dataRef} size={30} />}
                    subtitol={p ? subtitolParticipant(p, index, dataRef) : ""}
                    corregit={ambCorreccions && torn.segments.some((i) => dades.segmentsParticipants[String(i)] !== undefined)}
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
                    onMenu={editant === idx ? undefined : onMenu}
                    contingut={
                      editant === idx ? (
                        <EditorTorn
                          segments={torn.segments.map((i) => ({ i, start: t.segments[i]?.start ?? torn.start, text: (t.segments[i]?.text ?? "").trim() }))}
                          desant={patch.isPending}
                          onCancel={() => setEditant(null)}
                          onDesa={(canvis) => void desaText(idx, canvis)}
                        />
                      ) : undefined
                    }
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
              label={`Accions sobre la intervenció de ${nomDe(torns[menu.idx])} a ${hms(torns[menu.idx].start)}`}
              capcalera={capcaleraMenu(menu.idx, menu.variant, menu.seleccio)}
              grups={itemsMenu(menu.idx, menu.seleccio)}
              onClose={() => setMenu(null)}
            />
          )}

          {/* Barra d'accions de la selecció */}
          {modeSeleccio && seleccio.size > 0 && (
            <div className={`sticky ${barraBottom} z-30 px-8 sm:px-12 pb-8`}>
              <div role="region" aria-label="Accions sobre els torns seleccionats" className="flex flex-wrap items-center gap-8 rounded-card bg-slate-900 text-white shadow-card-hover px-12 py-8">
                <span className="text-[13px] font-semibold tabular-nums" aria-live="polite">
                  {seleccio.size} {seleccio.size === 1 ? "torn seleccionat" : "torns seleccionats"}
                </span>
                <div className="flex flex-wrap items-center justify-end gap-6 ml-auto">
                  <Popover
                    side="top"
                    align="right"
                    width={320}
                    trigger={(open, toggle) => (
                      <button
                        type="button"
                        onClick={toggle}
                        aria-expanded={open}
                        aria-haspopup="listbox"
                        disabled={patch.isPending}
                        className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-white text-text-primary text-[13px] font-semibold hover:bg-slate-100 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                      >
                        {patch.isPending ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <UserCheck size={14} aria-hidden />}
                        Assigna a…
                      </button>
                    )}
                  >
                    {(close) => (
                      <ParticipantPicker
                        participants={participants}
                        index={index}
                        dataRef={dataRef}
                        onCrea={creaPersona}
                        onTria={(v) => {
                          close();
                          void assignaSeleccio(v);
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

      {potEditar && (
        <SubstitueixDialog
          open={substitueix}
          onClose={() => setSubstitueix(false)}
          cercaInicial={cerca.trim()}
          textos={t.segments.map((s) => s.text)}
          desant={patch.isPending}
          onDesa={async (c) => {
            try {
              await patch.mutateAsync({ correccions: [{ tipus: "SUBSTITUIR", cerca: c.cerca, substitut: c.substitut, paraulaSencera: c.paraulaSencera }] });
              setSubstitueix(false);
              toastOk(`«${c.cerca}» substituït per «${c.substitut}»: ${c.n} ${c.n === 1 ? "cop" : "cops"}`);
              setCerca(c.substitut);
            } catch (e) {
              toastError(missatgeError(e, "No s'ha pogut fer la substitució"));
            }
          }}
        />
      )}
      <ModalDreceres open={dreceres} onClose={() => setDreceres(false)} />
    </div>
  );
}

/** Fila 3 del reproductor: temps, qui parla ara i «Segueix l'àudio» (idèntica a la del ple). */
function FranjaActual({
  temps,
  tornActiu,
  participant,
  index,
  dataRef,
  reproduint,
  segueix,
  setSegueix,
  compacte,
  setCompacte,
}: {
  temps: number;
  tornActiu: TornReunio | null;
  participant: ParticipantReunio | undefined;
  index: GrupsIndex;
  dataRef: Date | null;
  reproduint: boolean;
  segueix: boolean;
  setSegueix: (v: boolean) => void;
  compacte: boolean;
  setCompacte: (fn: (v: boolean) => boolean) => void;
}) {
  return (
    <div className="flex items-center gap-8 px-10 py-6 min-h-[40px] border-t border-border/70">
      <span className="tabular-nums text-[12px] font-semibold text-text-primary">{formatTemps(temps)}</span>
      {tornActiu ? (
        <span className="flex items-center gap-5 min-w-0 text-[12px] text-text-secondary" aria-live="off">
          {participant ? (
            <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: colorParticipant(participant, index, null, dataRef) }} aria-hidden />
          ) : (
            <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${colorParlant(tornActiu.speaker).dot}`} aria-hidden />
          )}
          <span className="truncate">{participant?.nom ?? nomParlant(tornActiu.speaker, {})}</span>
        </span>
      ) : (
        <span className="text-[12px] text-text-tertiary truncate">{reproduint ? "" : "Prem un torn per anar-hi"}</span>
      )}
      <label className="ml-auto flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none whitespace-nowrap min-h-[32px]">
        <input type="checkbox" checked={segueix} onChange={(e) => setSegueix(e.target.checked)} className="w-[14px] h-[14px] accent-[#0f4c81]" />
        Segueix l&apos;àudio
      </label>
      <IconButton label={compacte ? "Amplia el reproductor" : "Redueix el reproductor"} onClick={() => setCompacte((v) => !v)} size={30} className="lg:hidden">
        {compacte ? <ChevronsDown size={15} /> : <ChevronsUp size={15} />}
      </IconButton>
    </div>
  );
}

// ─── Correccions ─────────────────────────────────────────────────────────────

/** Editor inline del text d'un torn: un camp per segment (els temps es conserven). */
function EditorTorn({
  segments,
  desant,
  onCancel,
  onDesa,
}: {
  segments: Array<{ i: number; start: number; text: string }>;
  desant: boolean;
  onCancel: () => void;
  onDesa: (canvis: Array<{ segment: number; abans: string; ara: string }>) => void;
}) {
  const [textos, setTextos] = useState(() => segments.map((s) => s.text));
  const [error, setError] = useState<string | null>(null);
  const multi = segments.length > 1;

  function desa() {
    if (textos.some((x) => !x.trim())) {
      setError("El text no pot quedar buit. Si és soroll, marca el torn com a no identificat.");
      return;
    }
    onDesa(segments.map((s, k) => ({ segment: s.i, abans: s.text, ara: textos[k].trim() })).filter((c) => c.ara !== c.abans));
  }

  return (
    <form
      className="space-y-8"
      aria-label="Corregeix el text del torn"
      onSubmit={(e) => {
        e.preventDefault();
        desa();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          desa();
        }
      }}
    >
      {segments.map((s, k) => (
        <label key={s.i} className="block">
          {multi ? (
            <span className="block mb-3 text-[11px] font-semibold tabular-nums text-text-secondary">{formatTemps(s.start)}</span>
          ) : (
            <span className="sr-only">Text del torn</span>
          )}
          <textarea
            autoFocus={k === 0}
            value={textos[k]}
            onChange={(e) => setTextos((ts) => ts.map((x, j) => (j === k ? e.target.value : x)))}
            rows={Math.min(8, Math.max(2, Math.ceil(textos[k].length / 90)))}
            maxLength={4000}
            className={`${textareaCls} text-[14px] leading-[1.65] resize-y`}
          />
        </label>
      ))}
      {error && (
        <p role="alert" className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-8 py-6">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-6">
        <span className="hidden sm:inline text-[11px] text-text-tertiary mr-auto">Ctrl+Retorn per desar · Esc per cancel·lar</span>
        <ActionButton variant="ghost" size="sm" onClick={onCancel} className="ml-auto sm:ml-0">
          Cancel·la
        </ActionButton>
        <ActionButton type="submit" size="sm" loading={desant}>
          {!desant && <Check size={13} aria-hidden />} Desa la correcció
        </ActionButton>
      </div>
    </form>
  );
}

function SubstitueixDialog({
  open,
  onClose,
  cercaInicial,
  textos,
  desant,
  onDesa,
}: {
  open: boolean;
  onClose: () => void;
  cercaInicial: string;
  textos: string[];
  desant: boolean;
  onDesa: (c: { cerca: string; substitut: string; paraulaSencera: boolean; n: number }) => void;
}) {
  const [cerca, setCerca] = useState(cercaInicial);
  const [substitut, setSubstitut] = useState("");
  const [paraulaSencera, setParaulaSencera] = useState(true);
  useEffect(() => {
    if (open) {
      setCerca(cercaInicial);
      setSubstitut("");
    }
  }, [open, cercaInicial]);

  const n = useMemo(() => {
    const re = regexSubstitucio(cerca, paraulaSencera);
    if (!re) return 0;
    return textos.reduce((acc, tx) => acc + (tx.match(re)?.length ?? 0), 0);
  }, [cerca, paraulaSencera, textos]);

  return (
    <Modal open={open} onClose={onClose} title="Substitueix a tota la transcripció" subtitle="Per corregir noms propis, topònims o termes que la transcripció ha escrit malament." width={460}>
      <form
        className="space-y-12"
        onSubmit={(e) => {
          e.preventDefault();
          if (cerca.trim() && n > 0) onDesa({ cerca: cerca.trim(), substitut: substitut.trim(), paraulaSencera, n });
        }}
      >
        <Field label="Cerca">
          <input autoFocus value={cerca} onChange={(e) => setCerca(e.target.value)} maxLength={120} className={controlCls} />
        </Field>
        <Field label="Substitueix per">
          <input value={substitut} onChange={(e) => setSubstitut(e.target.value)} maxLength={120} className={controlCls} />
        </Field>
        <label className="flex items-center gap-8 min-h-[32px] text-[13px] text-text-secondary cursor-pointer select-none">
          <input type="checkbox" checked={paraulaSencera} onChange={(e) => setParaulaSencera(e.target.checked)} className="w-[16px] h-[16px] accent-[#0f4c81]" />
          Només paraules senceres (distingeix majúscules)
        </label>
        <p className={`text-[12px] ${n ? "text-text-secondary" : "text-amber-800"}`} aria-live="polite">
          {cerca.trim() ? (n ? `${n} ${n === 1 ? "coincidència" : "coincidències"} a la transcripció` : "Cap coincidència exacta a la transcripció") : "Escriu el text que vols substituir."}
        </p>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
          <ActionButton variant="secondary" onClick={onClose}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={desant} disabled={!cerca.trim() || n === 0}>
            {!desant && <Replace size={14} aria-hidden />} Substitueix{n ? ` (${n})` : ""}
          </ActionButton>
        </div>
      </form>
    </Modal>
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
  participant?: ParticipantReunio;
}

export function TempsPanelReunio({
  torns,
  perId,
  grups,
  index,
  dataRef,
  filtre,
  setFiltre,
  vista,
  setVista,
  plegable = true,
}: {
  torns: TornReunio[];
  perId: Map<string, ParticipantReunio>;
  grups: GrupParlants[];
  index: GrupsIndex;
  dataRef: Date | null;
  filtre?: Set<string>;
  setFiltre?: React.Dispatch<React.SetStateAction<Set<string>>>;
  vista: "persones" | "blocs";
  setVista: (v: "persones" | "blocs") => void;
  plegable?: boolean;
}) {
  const [obert, setObert] = useState(true);
  const [tots, setTots] = useState(false);
  const grupPerId = useMemo(() => new Map(grups.map((g) => [g.id, g])), [grups]);

  const { persones, blocs } = useMemo(() => {
    let total = 0;
    const per = new Map<string, FilaTemps>();
    const perBloc = new Map<string, FilaTemps & { membres: Set<string> }>();
    for (const torn of torns) {
      const d = Math.max(0, torn.end - torn.start);
      total += d;
      const p = torn.participantId ? perId.get(torn.participantId) : undefined;
      const clau = p ? `p:${p.id}` : `s:${torn.speaker ?? "?"}`;
      let f = per.get(clau);
      if (!f) {
        f = {
          clau,
          nom: p ? p.nom : nomParlant(torn.speaker, {}),
          detall: p ? subtitolParticipant(p, index, dataRef) || TIPUS_PARTICIPANT_LABEL[p.tipus] : "No identificat",
          segons: 0,
          pct: 0,
          torns: 0,
          color: p ? colorParticipant(p, index, null, dataRef) : null,
          speaker: torn.speaker,
          participant: p,
        };
        per.set(clau, f);
      }
      f.segons += d;
      f.torns++;
      const g = p?.grupParlantsId ? grupPerId.get(p.grupParlantsId) : undefined;
      const bClau = p ? `b:${g?.id ?? ""}` : "n";
      let b = perBloc.get(bClau);
      if (!b) {
        b = { clau: bClau, nom: p ? g?.nom ?? "Sense bloc" : "No identificats", detall: "", segons: 0, pct: 0, torns: 0, color: g?.color ?? COLOR_NEUTRE, speaker: null, membres: new Set() };
        perBloc.set(bClau, b);
      }
      b.segons += d;
      b.torns++;
      b.membres.add(clau);
    }
    const fin = <T extends FilaTemps>(arr: T[]) => arr.map((f) => ({ ...f, pct: total ? (f.segons / total) * 100 : 0 })).sort((a, b) => b.segons - a.segons);
    return {
      persones: fin(Array.from(per.values())),
      blocs: fin(
        Array.from(perBloc.values()).map((b) => ({
          ...b,
          detall: b.clau === "n" ? `${b.membres.size} ${b.membres.size === 1 ? "veu" : "veus"}` : `${b.membres.size} ${b.membres.size === 1 ? "persona" : "persones"}`,
        })),
      ),
    };
  }, [torns, perId, grupPerId, index, dataRef]);

  const files = vista === "persones" ? persones : blocs;
  const visibles = tots ? files : files.slice(0, 8);
  const commuta = (clau: string) =>
    setFiltre?.((f) => {
      const n = new Set(f);
      if (n.has(clau)) n.delete(clau);
      else n.add(clau);
      return n;
    });

  const cos = (
    <div id="reunio-temps-cos" className="px-8 pb-10">
      <div className="flex items-center gap-8 px-6 pb-8">
        <div className="inline-flex p-2 rounded-small bg-slate-100 border border-border" role="group" aria-label="Agrupa per">
          {(["persones", "blocs"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={vista === v}
              onClick={() => {
                setVista(v);
                setTots(false);
              }}
              className={`h-[28px] px-10 rounded-[6px] text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${vista === v ? "bg-surface text-text-primary font-semibold shadow-card" : "text-text-secondary hover:text-text-primary"}`}
            >
              {v === "persones" ? "Persones" : "Blocs"}
            </button>
          ))}
        </div>
        {setFiltre && <span className="text-[11px] text-text-tertiary leading-snug">Prem per filtrar</span>}
      </div>
      {vista === "blocs" && grups.length === 0 && (
        <p className="px-6 pb-8 text-[11px] text-text-secondary leading-relaxed">Encara no hi ha blocs. Crea&apos;ls a la pestanya «Parlants i blocs» (p. ex. Govern i Nosaltres).</p>
      )}
      <ul className="space-y-2">
        {visibles.map((f) => {
          const on = !!filtre?.has(f.clau);
          const contingut = (
            <>
              {vista === "blocs" ? (
                <span className="w-[24px] h-[24px] rounded-small shrink-0" style={{ backgroundColor: f.color ?? COLOR_NEUTRE }} aria-hidden />
              ) : f.participant ? (
                <AvatarParticipant participant={f.participant} index={index} dataRef={dataRef} size={26} />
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
            </>
          );
          return (
            <li key={f.clau}>
              {setFiltre ? (
                <button
                  type="button"
                  onClick={() => commuta(f.clau)}
                  aria-pressed={on}
                  className={`w-full flex items-center gap-8 px-6 py-6 rounded-small text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${on ? "bg-brand-light ring-1 ring-inset ring-brand/30" : "hover:bg-background"}`}
                >
                  {contingut}
                </button>
              ) : (
                <div className="flex items-center gap-8 px-6 py-6">{contingut}</div>
              )}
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
  );

  if (!plegable) return cos;

  return (
    <section aria-labelledby="reunio-temps-titol" className="bg-surface border border-border rounded-card shadow-card">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        aria-controls="reunio-temps-cos"
        className="w-full flex items-center gap-8 px-14 py-10 text-left min-h-[44px] rounded-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <Users size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="reunio-temps-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
          Temps de paraula
        </h3>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && cos}
    </section>
  );
}

// ─── Àudio i exportació ──────────────────────────────────────────────────────

function AudioPanelReunio({ api, gravacio, durada, onCopia }: { api: string; gravacio: GravacioResum; durada: number; onCopia: () => void }) {
  const detall = [durada ? formatTemps(durada) : null, formatMida(gravacio.audioMida)].filter(Boolean).join(" · ");
  const enllac = "inline-flex items-center justify-center gap-5 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary shadow-sm hover:border-slate-300 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";
  return (
    <section aria-labelledby="reunio-audio-titol" className="bg-surface border border-border rounded-card shadow-card p-14 space-y-10">
      <div className="flex items-center gap-8">
        <AudioLines size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="reunio-audio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary flex-1">
          Àudio i exportació
        </h3>
        {detall && <span className="text-[11px] text-text-secondary tabular-nums">{detall}</span>}
      </div>
      {gravacio.audioDisponible ? (
        <a href={`${api}/audio?descarregar=1`} className={`${enllac} w-full`} download>
          <Download size={13} aria-hidden /> Descarrega l&apos;àudio
        </a>
      ) : (
        <p className="text-[12px] text-text-secondary leading-relaxed">L&apos;àudio ja no es conserva al servidor.</p>
      )}
      <div className="grid grid-cols-3 gap-6">
        <a href={`${api}/transcripcio/exportar?format=txt`} className={enllac} download aria-label="Exporta la transcripció en TXT">
          <FileText size={13} aria-hidden /> TXT
        </a>
        <a href={`${api}/transcripcio/exportar?format=srt`} className={enllac} download aria-label="Exporta els subtítols en SRT">
          <Subtitles size={13} aria-hidden /> SRT
        </a>
        <button type="button" onClick={onCopia} className={enllac} aria-label="Copia tota la transcripció">
          <Copy size={13} aria-hidden /> Copia
        </button>
      </div>
      <p className="text-[11px] text-text-tertiary leading-relaxed">
        L&apos;àudio no té cap enllaç públic: només el pot escoltar qui té accés a aquesta reunió. Contingut confidencial: comparteix-lo amb criteri.
      </p>
    </section>
  );
}
