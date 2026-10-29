"use client";

/**
 * Peces compartides de les pàgines de Reunions: dates, xips d'estat, fases,
 * bloc de data, pila de participants, progrés de les feines de fons i el
 * text autodesat de la fitxa.
 */

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, Lock, RotateCcw } from "lucide-react";
import { ActionButton, textareaCls } from "@/components/municipi/tauler/ui";
import { Xip } from "@/components/municipi/preparacio/ui";
import { BarraProgres } from "@/components/municipi/plens/ui";
import type { ColorUI } from "@/lib/municipi-preparacio";
import {
  BANDOL_COLOR,
  ESTAT_GRAVACIO_LABEL,
  ESTAT_REUNIO_LABEL,
  FORMAT_REUNIO_LABEL,
  type EstatReunio,
  type FitxaReunioInput,
  type FormatReunio,
  type ReunioResum,
} from "@/lib/municipi-reunions";
import { errorText, generacioActiva, gravacioActiva, usePatchReunio } from "./useReunions";

// ─── Dates ───────────────────────────────────────────────────────────────────

/** «dc. 12 de novembre» (amb l'any si no és l'actual) */
export function dataReunio(iso: string | null | undefined, ambDiaSetmana = true): string {
  if (!iso) return "Sense data";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const anyActual = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("ca-ES", { ...(ambDiaSetmana ? { weekday: "short" } : {}), day: "numeric", month: "long", ...(anyActual ? {} : { year: "numeric" }) });
}

export function horaReunio(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toLocaleTimeString("ca-ES", { hour: "2-digit", minute: "2-digit" });
}

/** «10:00–11:00» si hi ha durada prevista */
export function franjaHoraria(iso: string | null | undefined, durada: number | null | undefined): string {
  const h = horaReunio(iso);
  if (!h || !iso || !durada) return h;
  return `${h}–${horaReunio(new Date(new Date(iso).getTime() + durada * 60_000).toISOString())}`;
}

/** Dies naturals fins a la data (negatiu: ja ha passat) */
export function diesFins(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  const dia = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const ara = new Date();
  const avui = new Date(ara.getFullYear(), ara.getMonth(), ara.getDate());
  return Math.round((dia.getTime() - avui.getTime()) / 86_400_000);
}

export function textDies(n: number | null): string | null {
  if (n == null) return null;
  if (n === 0) return "avui";
  if (n === 1) return "demà";
  if (n === -1) return "ahir";
  return n > 0 ? `d'aquí a ${n} dies` : `fa ${-n} dies`;
}

/** «fa 5 min», «fa 2 h», «ahir», «fa 3 dies» */
export function tempsRelatiu(iso: string | null | undefined, ara = Date.now()): string {
  if (!iso) return "—";
  const s = Math.round((ara - new Date(iso).getTime()) / 1000);
  if (s < 45) return "ara mateix";
  if (s < 3600) return `fa ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86_400) return `fa ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86_400);
  if (d < 30) return d === 1 ? "ahir" : `fa ${d} dies`;
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

/** «1 h 05 min», «12 min», «45 s» */
export function duradaText(segons: number | null | undefined): string {
  if (segons == null || !isFinite(segons)) return "—";
  const s = Math.round(segons);
  if (s < 60) return `${s} s`;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

export const plural = (n: number, u: string, p: string) => `${n.toLocaleString("ca-ES")} ${n === 1 ? u : p}`;

/** Valors per a <input type="date"> i <input type="time"> en hora local */
export function partsDataLocal(iso: string | null | undefined): { data: string; hora: string } {
  if (!iso) return { data: "", hora: "" };
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { data: "", hora: "" };
  const p = (n: number) => String(n).padStart(2, "0");
  return { data: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, hora: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

/** Data i hora locals → ISO (null si la data no és completa) */
export function isoDeLocal(data: string, hora: string): string | null {
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(data)) return null;
  const d = new Date(`${data}T${/^\d{2}:\d{2}$/.test(hora) ? hora : "00:00"}:00`);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

// ─── Fases ───────────────────────────────────────────────────────────────────

export type EstatPas = "fet" | "actiu" | "pendent";

/** Estat de cada fase (Preparació → Reunió → Conclusions) */
export function fasesDe(r: Pick<ReunioResum, "analisi" | "conclusions" | "gravacio" | "estat" | "dataInici">, teActa = false): [EstatPas, EstatPas, EstatPas] {
  const teAnalisi = !!r.analisi.at || r.analisi.estat === "COMPLETAT";
  const teConclusions = !!r.conclusions.at || r.conclusions.estat === "COMPLETAT";
  const teReunio = r.gravacio?.estat === "COMPLETAT" || teActa || ["CELEBRADA", "TANCADA"].includes(r.estat);
  const passada = (diesFins(r.dataInici) ?? 1) < 0;
  const reunioEnCurs = !!r.gravacio && r.gravacio.estat !== "SENSE_AUDIO";
  const p1: EstatPas = teAnalisi || teReunio || teConclusions ? "fet" : "actiu";
  const p2: EstatPas = teReunio ? "fet" : reunioEnCurs || passada || teAnalisi ? "actiu" : "pendent";
  const p3: EstatPas = teConclusions ? "fet" : teReunio ? "actiu" : "pendent";
  return [p1, p2, p3];
}

const NOMS_FASE = ["Preparació", "Reunió", "Conclusions"];

/** Tres punts de 8 px (fet, actiu, pendent) */
export function FasesMini({ fases }: { fases: [EstatPas, EstatPas, EstatPas] }) {
  const actiu = Math.max(0, fases.findIndex((f) => f === "actiu"));
  const totes = fases.every((f) => f === "fet");
  return (
    <span className="inline-flex items-center gap-4">
      {fases.map((f, i) => (
        <span
          key={i}
          aria-hidden
          title={`${NOMS_FASE[i]}: ${f === "fet" ? "fet" : f === "actiu" ? "en curs" : "pendent"}`}
          className={`w-[8px] h-[8px] rounded-full ${f === "fet" ? "bg-emerald-500" : f === "actiu" ? "bg-brand" : "bg-slate-200"}`}
        />
      ))}
      <span className="sr-only">{totes ? "Totes les fases fetes" : `Fase: ${NOMS_FASE[actiu]} (${actiu + 1} de 3)`}</span>
    </span>
  );
}

// ─── Xips ────────────────────────────────────────────────────────────────────

const COLOR_ESTAT: Record<EstatReunio, ColorUI> = {
  PLANIFICADA: "sky",
  PREPARADA: "sky",
  CELEBRADA: "indigo",
  TANCADA: "emerald",
  AJORNADA: "amber",
  CANCELLADA: "slate",
};

export function EstatReunioXip({ estat }: { estat: EstatReunio }) {
  return <Xip color={COLOR_ESTAT[estat]}>{ESTAT_REUNIO_LABEL[estat]}</Xip>;
}

export function FormatXip({ format }: { format: FormatReunio }) {
  return <Xip color="slate">{FORMAT_REUNIO_LABEL[format]}</Xip>;
}

export function RestringidaXip() {
  return (
    <span
      title="Només la veuen les persones amb accés explícit"
      className="inline-flex items-center gap-4 px-8 py-[2px] rounded-pill border border-orange-200 bg-orange-50 text-orange-800 text-[11px] font-semibold whitespace-nowrap"
    >
      <Lock size={11} aria-hidden /> Restringida
    </span>
  );
}

const PuntViu = () => <span className="w-[6px] h-[6px] rounded-full bg-indigo-500 animate-pulse motion-reduce:animate-none" aria-hidden />;

/** Xip de la feina en curs (prioritària) o de l'estat dels informes. */
export function FeinaXip({ r }: { r: Pick<ReunioResum, "analisi" | "conclusions" | "gravacio"> }) {
  const g = r.gravacio;
  if (g && gravacioActiva(g.estat)) {
    return (
      <Xip color="indigo" icon={<PuntViu />}>
        {g.estat === "TRANSCRIVINT" ? `Transcrivint ${Math.round(g.progres)} %` : ESTAT_GRAVACIO_LABEL[g.estat]}
      </Xip>
    );
  }
  if (generacioActiva(r.conclusions.estat)) return <Xip color="indigo" icon={<PuntViu />}>Generant les conclusions</Xip>;
  if (generacioActiva(r.analisi.estat)) return <Xip color="indigo" icon={<PuntViu />}>Generant l&apos;anàlisi</Xip>;
  if (g?.estat === "ERROR") return <Xip color="rose">Error a la transcripció</Xip>;
  if (r.conclusions.at) return <Xip color="emerald">Conclusions llestes</Xip>;
  if (g?.estat === "COMPLETAT") return <Xip color="emerald">Transcrita</Xip>;
  if (g?.estat === "PUJAT") return <Xip color="amber">Àudio per transcriure</Xip>;
  if (r.analisi.at) return <Xip color="emerald">Anàlisi llesta</Xip>;
  return <Xip color="slate">Sense anàlisi</Xip>;
}

// ─── Bloc de data i participants ─────────────────────────────────────────────

export function DataBloc({ iso }: { iso: string | null }) {
  const d = iso ? new Date(iso) : null;
  const valid = d && !isNaN(d.getTime());
  return (
    <span className="w-[44px] h-[48px] shrink-0 rounded-small border border-border bg-background flex flex-col items-center justify-center" aria-hidden>
      {valid ? (
        <>
          <span className="text-[18px] font-bold tabular-nums text-text-primary leading-none">{d!.getDate()}</span>
          <span className="mt-2 text-[10px] font-bold uppercase tracking-[1px] text-text-secondary leading-none">
            {d!.toLocaleDateString("ca-ES", { month: "short" }).replace(".", "").slice(0, 3)}
          </span>
        </>
      ) : (
        <span className="text-[16px] font-bold text-text-tertiary">?</span>
      )}
    </span>
  );
}

export function inicialsNom(nom: string): string {
  const p = nom.replace(/[^\p{L}\s'-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!p.length) return "?";
  return ((p[0][0] ?? "") + (p.length > 1 ? p[p.length - 1][0] ?? "" : "")).toUpperCase();
}

/** Avatars petits (màxim 3 i «+N») amb el color del bàndol; els externs, quadrats. */
export function ParticipantsStack({ participants, max = 3, size = 24 }: { participants: ReunioResum["participants"]; max?: number; size?: number }) {
  if (!participants.length) return null;
  const visibles = participants.slice(0, max);
  const resta = participants.length - visibles.length;
  return (
    <span className="inline-flex items-center" title={participants.map((p) => p.nom).join(", ")}>
      {visibles.map((p, i) => (
        <span
          key={p.id}
          aria-hidden
          style={{ width: size, height: size, backgroundColor: BANDOL_COLOR[p.bandol], fontSize: Math.max(9, Math.round(size * 0.38)) }}
          className={`inline-flex items-center justify-center text-white font-semibold ring-2 ring-surface ${p.tipus === "EXTERN" ? "rounded-[6px]" : "rounded-full"} ${i ? "-ml-6" : ""}`}
        >
          {inicialsNom(p.nom)}
        </span>
      ))}
      {resta > 0 && (
        <span
          aria-hidden
          style={{ width: size, height: size }}
          className="-ml-6 inline-flex items-center justify-center rounded-full bg-slate-100 ring-2 ring-surface text-[10px] font-bold text-text-secondary"
        >
          +{resta}
        </span>
      )}
      <span className="sr-only">{participants.map((p) => p.nom).join(", ")}</span>
    </span>
  );
}

// ─── Progrés de generació (anàlisi / conclusions) ────────────────────────────

export const PASSOS_PREVIA = ["Preparant el dossier", "Analitzant amb la IA", "Validant i desant"];
export const PASSOS_CONCLUSIONS = ["Extraient afirmacions", "Cercant antecedents", "Redactant les conclusions", "Validant i desant"];

export function pasDeFase(fase: string | null, tipus: "PREVIA" | "CONCLUSIONS"): number {
  if (!fase) return 0;
  if (/corregint|validant|desant/i.test(fase)) return tipus === "PREVIA" ? 2 : 3;
  if (tipus === "PREVIA") return /analitzant/i.test(fase) ? 1 : 0;
  if (/pas 3|redactant/i.test(fase)) return 2;
  if (/pas 2|antecedents/i.test(fase)) return 1;
  if (/pas 1|extraient/i.test(fase)) return 0;
  return 0;
}

/** Comptador de temps transcorregut mentre `actiu` (des que la pàgina ho veu). */
export function useCronometre(actiu: boolean): string {
  const inici = useRef<number | null>(null);
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    if (!actiu) {
      inici.current = null;
      return;
    }
    if (inici.current == null) inici.current = Date.now();
    const t = window.setInterval(() => setAra(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [actiu]);
  const s = inici.current ? Math.max(0, Math.round((ara - inici.current) / 1000)) : 0;
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

/** Franja de progrés d'una generació amb IA, o d'error amb reintent. */
export function ProgresGeneracio({
  tipus,
  enCurs,
  fase,
  error,
  teVersions,
  onReintenta,
  reintentant,
  compacte = false,
}: {
  tipus: "PREVIA" | "CONCLUSIONS";
  enCurs: boolean;
  fase: string | null;
  error: string | null;
  teVersions: boolean;
  onReintenta?: () => void;
  reintentant?: boolean;
  compacte?: boolean;
}) {
  const temps = useCronometre(enCurs);
  const nom = tipus === "PREVIA" ? "l'anàlisi prèvia" : "les conclusions";
  if (error && !enCurs) {
    return (
      <div role="alert" className="rounded-card border border-red-200 bg-red-50 px-14 py-12 flex flex-col sm:flex-row sm:items-center gap-10">
        <AlertCircle size={16} className="text-red-700 shrink-0" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-red-800">No s&apos;ha pogut generar {nom}</p>
          <p className="text-[12px] text-red-800 break-words">{error}</p>
          {teVersions && <p className="text-[11px] text-red-700 mt-2">Es continua mostrant la darrera versió vàlida.</p>}
        </div>
        {onReintenta && (
          <ActionButton variant="secondary" onClick={onReintenta} loading={reintentant}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        )}
      </div>
    );
  }
  if (!enCurs) return null;
  const passos = tipus === "PREVIA" ? PASSOS_PREVIA : PASSOS_CONCLUSIONS;
  const pas = Math.min(pasDeFase(fase, tipus), passos.length - 1);
  const pct = Math.round(((pas + 0.5) / passos.length) * 100);
  const text = fase ?? passos[pas];
  return (
    <section aria-label={`Generació de ${nom}`} className="rounded-card border border-indigo-200 bg-indigo-50/70 px-14 py-12">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <Loader2 size={15} className="text-indigo-700 animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="text-[13px] font-semibold text-indigo-900 flex-1 min-w-[200px]" aria-live="polite">
          Generant {nom} · pas {pas + 1} de {passos.length}: {text}
        </p>
        <span className="text-[12px] text-indigo-800 tabular-nums" title="Temps transcorregut des que has obert la pàgina o has llançat la generació">
          ~{pct} % · {temps}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`Progrés de la generació de ${nom}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`Pas ${pas + 1} de ${passos.length}: ${text}`}
        className="mt-10 grid gap-4"
        style={{ gridTemplateColumns: `repeat(${passos.length}, minmax(0, 1fr))` }}
      >
        {passos.map((s, i) => (
          <div key={s} className="min-w-0">
            <div className="h-[6px] rounded-full bg-indigo-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all motion-reduce:transition-none ${
                  i < pas ? "w-full bg-indigo-600" : i === pas ? "w-1/2 bg-indigo-500 animate-pulse motion-reduce:animate-none" : "w-0"
                }`}
              />
            </div>
            <p className={`mt-4 text-[11px] truncate flex items-center gap-3 ${i <= pas ? "text-indigo-900 font-semibold" : "text-indigo-700/70"}`}>
              {i < pas && <Check size={11} aria-hidden />}
              {s}
            </p>
          </div>
        ))}
      </div>
      {!compacte && (
        <p className="mt-8 text-[11px] text-indigo-800">
          Pot trigar uns minuts segons la quantitat de material. Pots continuar treballant o tancar la pàgina: {nom} es desaran igualment.
        </p>
      )}
    </section>
  );
}

/** Franja compacta del progrés de la transcripció (la gran és a la pestanya «Reunió»). */
export function ProgresTranscripcio({ r, onObre }: { r: Pick<ReunioResum, "gravacio">; onObre?: () => void }) {
  const g = r.gravacio;
  if (!g || !gravacioActiva(g.estat)) return null;
  const indeterminat = g.estat === "PENDENT" || g.estat === "ENVIAT";
  const fase = g.fase || ESTAT_GRAVACIO_LABEL[g.estat];
  return (
    <section aria-label="Transcripció de la reunió" className="rounded-card border border-indigo-200 bg-indigo-50/70 px-14 py-10 space-y-8">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <Loader2 size={15} className="text-indigo-700 animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="text-[13px] font-semibold text-indigo-900 flex-1 min-w-[180px]" aria-live="polite">
          Transcripció · {fase}
        </p>
        {!indeterminat && <span className="text-[12px] font-semibold text-indigo-800 tabular-nums">{Math.round(g.progres)} %</span>}
        {onObre && (
          <button type="button" onClick={onObre} className="text-[12px] font-semibold text-indigo-800 hover:underline min-h-[28px]">
            Veure-ho
          </button>
        )}
      </div>
      <BarraProgres value={g.progres} label="Progrés de la transcripció" barCls="bg-indigo-500" indeterminate={indeterminat} />
    </section>
  );
}

// ─── Text autodesat de la fitxa ──────────────────────────────────────────────

type CampText = "objectiu" | "context" | "resultatDesitjat" | "liniesVermelles" | "instruccionsIA" | "notesResultat" | "convocantDetall";

/**
 * Àrea de text que es desa sola (1,2 s després de deixar d'escriure, o en sortir).
 * Mostra l'estat del desament i no trepitja el que l'usuari escriu.
 */
export function TextAutodesat({
  reunioId,
  camp,
  valor,
  potEditar,
  files = 4,
  label,
  placeholder,
  buit = "Encara no s'hi ha escrit res.",
}: {
  reunioId: string;
  camp: CampText;
  valor: string | null;
  potEditar: boolean;
  files?: number;
  label: string;
  placeholder?: string;
  buit?: string;
}) {
  const patch = usePatchReunio(reunioId);
  const [text, setText] = useState(valor ?? "");
  const [estat, setEstat] = useState<"net" | "brut" | "desant" | "desat" | "error">("net");
  const [error, setError] = useState<string | null>(null);
  const desat = useRef(valor ?? "");
  const temporitzador = useRef<number | null>(null);
  const statusId = useId();

  useEffect(() => {
    const v = valor ?? "";
    if (text === desat.current && v !== desat.current) {
      desat.current = v;
      setText(v);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  useEffect(
    () => () => {
      if (temporitzador.current) window.clearTimeout(temporitzador.current);
    },
    []
  );

  const desa = (t: string) => {
    if (temporitzador.current) window.clearTimeout(temporitzador.current);
    temporitzador.current = null;
    if (t === desat.current) {
      setEstat((e) => (e === "brut" ? "net" : e));
      return;
    }
    setEstat("desant");
    const cos: Partial<FitxaReunioInput> = { [camp]: t.trim() ? t : null };
    patch.mutate(cos, {
      onSuccess: () => {
        desat.current = t;
        setEstat("desat");
        setError(null);
      },
      onError: (e) => {
        setEstat("error");
        setError(errorText(e));
      },
    });
  };

  if (!potEditar) {
    return valor ? (
      <p className="text-[13px] text-text-primary whitespace-pre-wrap leading-relaxed break-words">{valor}</p>
    ) : (
      <p className="text-[12px] text-text-tertiary">{buit}</p>
    );
  }

  return (
    <div>
      <textarea
        value={text}
        aria-label={label}
        aria-describedby={statusId}
        rows={files}
        placeholder={placeholder}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          setEstat("brut");
          if (temporitzador.current) window.clearTimeout(temporitzador.current);
          temporitzador.current = window.setTimeout(() => desa(t), 1200);
        }}
        onBlur={() => desa(text)}
        className={`${textareaCls} resize-y text-[13px]`}
      />
      <p id={statusId} aria-live="polite" className="mt-4 min-h-[16px] text-[11px] flex items-center gap-4">
        {estat === "desant" && (
          <span className="inline-flex items-center gap-4 text-text-secondary">
            <Loader2 size={11} className="animate-spin motion-reduce:animate-none" aria-hidden /> Desant…
          </span>
        )}
        {estat === "desat" && (
          <span className="inline-flex items-center gap-4 text-emerald-700">
            <Check size={11} aria-hidden /> Desat
          </span>
        )}
        {estat === "brut" && <span className="text-text-tertiary">Canvis sense desar</span>}
        {estat === "error" && (
          <span className="inline-flex flex-wrap items-center gap-4 text-red-700">
            <AlertCircle size={11} aria-hidden /> No s&apos;ha pogut desar: {error}.{" "}
            <button type="button" onClick={() => desa(text)} className="underline font-semibold">
              Torna-ho a provar
            </button>
          </span>
        )}
      </p>
    </div>
  );
}
