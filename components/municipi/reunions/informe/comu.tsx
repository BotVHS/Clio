"use client";

/**
 * Peces compartides dels informes IA de les reunions (anàlisi prèvia i
 * conclusions): context (participants, blocs, salt a l'àudio, enllaços de
 * fonts), «qui» resolt contra la reunió, xips de temps clicables, fonts,
 * marca de confidencialitat, secció amb índex lateral i petites mesures.
 *
 * Components purament de presentació: no fan cap petició.
 */

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, FileText, Lock, PlayCircle, Quote, Users } from "lucide-react";
import { ACCIO_RECOMANADA_LABEL, CLASSES_COLOR, type ColorUI } from "@/lib/municipi-preparacio";
import { BANDOL_COLOR, BANDOL_LABEL, type Bandol, type GrupParlants, type ParticipantReunio } from "@/lib/municipi-reunions";
import type { ACCIO_SEGUIMENT, POSTURA, QuiReunio, RefFontReunio, TIPUS_FONT_REUNIO } from "@/lib/municipi-reunions-ia";
import { Desplegable, Xip } from "@/components/municipi/preparacio/ui";

// ─── Context ─────────────────────────────────────────────────────────────────

export interface CtxInformeReunio {
  participants: Map<string, ParticipantReunio>;
  perRegidor: Map<string, ParticipantReunio>;
  grups: Map<string, GrupParlants>;
  /** Salta el reproductor d'àudio de la reunió (segons) */
  onSeek?: (segons: number) => void;
  /** Enllaç d'una font (moment d'un ple, decret, fitxa del regidor...) */
  hrefFont?: (f: RefFontReunio) => string | null;
}

const Ctx = createContext<CtxInformeReunio>({ participants: new Map(), perRegidor: new Map(), grups: new Map() });
export const useCtxInformeReunio = () => useContext(Ctx);

export function InformeReunioProvider({
  participants,
  grups,
  onSeek,
  hrefFont,
  children,
}: {
  participants: ParticipantReunio[];
  grups: GrupParlants[];
  onSeek?: (segons: number) => void;
  hrefFont?: (f: RefFontReunio) => string | null;
  children: React.ReactNode;
}) {
  const value = useMemo<CtxInformeReunio>(
    () => ({
      participants: new Map(participants.map((p) => [p.id, p])),
      perRegidor: new Map(participants.filter((p) => p.regidorId).map((p) => [p.regidorId as string, p])),
      grups: new Map(grups.map((g) => [g.id, g])),
      onSeek,
      hrefFont,
    }),
    [participants, grups, onSeek, hrefFont]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ─── Format ──────────────────────────────────────────────────────────────────

/** 83 → «01:23»; 3723 → «1:02:03» */
export function fmtTemps(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "";
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
}

/** Durada llegible: «45 s», «12 min», «1 h 05 min» */
export function fmtDurada(s: number | null | undefined): string {
  if (s == null || !Number.isFinite(s)) return "—";
  const t = Math.round(s);
  if (t < 60) return `${t} s`;
  const min = Math.round(t / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

export function fmtPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v.toLocaleString("ca-ES", { maximumFractionDigits: 1 })} %`;
}

export const plural = (n: number, u: string, p: string) => `${n} ${n === 1 ? u : p}`;

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/;
export const esDataISO = (s: string | null | undefined): s is string => !!s && RE_DATA.test(s.trim());

/** «2026-11-19» → «19 nov. 2026»; altres expressions es deixen tal qual */
export function fmtDataReunio(s: string | null | undefined): string {
  if (!s) return "";
  if (!esDataISO(s)) return s;
  const d = new Date(`${s.trim()}T12:00:00`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

/** Termini d'una data ISO ja passada */
export function esVencut(s: string | null | undefined): boolean {
  if (!esDataISO(s)) return false;
  const avui = new Date();
  avui.setHours(0, 0, 0, 0);
  return new Date(`${s.trim()}T23:59:59`).getTime() < avui.getTime();
}

// ─── Seccions ────────────────────────────────────────────────────────────────

export const ETIQUETA = "text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary";

type ToSeccio = "default" | "orange" | "emerald" | "rose";
const TO_SECCIO: Record<ToSeccio, string> = {
  default: "border-border",
  orange: "border-orange-200",
  emerald: "border-emerald-200",
  rose: "border-rose-200",
};

/** Targeta de secció (h3) amb icona, comptador i accions a la dreta (mateix aspecte que el ple). */
export function Seccio({
  id,
  titol,
  icon,
  n,
  dreta,
  subtitol,
  to = "default",
  children,
  className = "",
}: {
  id: string;
  titol: string;
  icon: React.ReactNode;
  n?: number;
  dreta?: React.ReactNode;
  subtitol?: React.ReactNode;
  to?: ToSeccio;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titol`} className={`scroll-mt-[120px] rounded-card border bg-surface shadow-card min-w-0 ${TO_SECCIO[to]} ${className}`}>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-6 px-14 sm:px-16 pt-12 pb-10">
        <span className="w-[28px] h-[28px] rounded-small bg-background border border-border text-text-secondary flex items-center justify-center shrink-0" aria-hidden>
          {icon}
        </span>
        <div className="flex-1 min-w-[140px]">
          <h3 id={`${id}-titol`} className="text-[15px] font-semibold text-text-primary leading-snug flex flex-wrap items-center gap-6">
            {titol}
            {n != null && n > 0 && (
              <span className="min-w-[20px] h-[18px] px-6 inline-flex items-center justify-center rounded-pill bg-slate-100 text-[11px] font-bold text-text-secondary tabular-nums">{n}</span>
            )}
          </h3>
          {subtitol && <p className="text-[12px] text-text-secondary leading-snug mt-1">{subtitol}</p>}
        </div>
        {dreta && <div className="flex flex-wrap items-center gap-6 print:hidden">{dreta}</div>}
      </div>
      <div className="px-14 sm:px-16 pb-14">{children}</div>
    </section>
  );
}

/** Secció confidencial: vora taronja i franja explicativa sota la capçalera */
export function SeccioConfidencial(props: React.ComponentProps<typeof Seccio>) {
  const { children, ...resta } = props;
  return (
    <Seccio {...resta} to="orange" dreta={<>{props.dreta}<ConfidencialXip /></>}>
      <FranjaConfidencial className="mb-12" />
      {children}
    </Seccio>
  );
}

export function ConfidencialXip({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-4 px-8 py-[2px] rounded-pill border border-orange-200 bg-orange-50 text-orange-800 text-[11px] font-semibold whitespace-nowrap ${className}`}>
      <Lock size={11} aria-hidden /> Confidencial de la reunió
    </span>
  );
}

export function FranjaConfidencial({ className = "" }: { className?: string }) {
  return (
    <p role="note" className={`flex items-start gap-8 rounded-small bg-orange-50/60 border border-orange-200 px-10 py-8 text-[12px] text-orange-900 leading-relaxed ${className}`}>
      <Lock size={13} className="shrink-0 mt-2" aria-hidden />
      <span>
        Només ho veu qui té el permís «Contradiccions i perfils». No s&apos;inclou al PDF ni s&apos;envia per MCP llevat que ho activis en exportar.
      </span>
    </p>
  );
}

/** Lloc de les seccions confidencials quan l'usuari no hi té accés */
export function ConfidencialBloquejat({ id, titol }: { id: string; titol: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-titol`} className="scroll-mt-[120px] rounded-card border border-dashed border-orange-200 bg-surface px-16 py-20 flex flex-col items-center text-center gap-6">
      <span className="w-[36px] h-[36px] rounded-full bg-orange-50 border border-orange-200 text-orange-700 flex items-center justify-center" aria-hidden>
        <Lock size={15} />
      </span>
      <h3 id={`${id}-titol`} className="text-[14px] font-semibold text-text-primary">
        {titol}
      </h3>
      <p className="text-[12px] text-text-secondary max-w-[440px] leading-relaxed">Aquesta secció és confidencial. Demana accés a un administrador de l&apos;espai.</p>
    </section>
  );
}

// ─── Índex de seccions ───────────────────────────────────────────────────────

export interface EntradaIndex {
  clau: string;
  label: string;
  n?: number;
  confidencial?: boolean;
  alerta?: boolean;
}

function anarA(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const redueix = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: redueix ? "auto" : "smooth", block: "start" });
}

/** Secció visible (la primera que travessa la franja superior de la pantalla) */
export function useSeccioActiva(ids: string[]): string | null {
  const [actiu, setActiu] = useState<string | null>(ids[0] ?? null);
  const clau = ids.join("|");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const visibles = new Map<string, boolean>();
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visibles.set(e.target.id, e.isIntersecting);
        const primer = ids.find((id) => visibles.get(id));
        if (primer) setActiu(primer);
      },
      { rootMargin: "-80px 0px -60% 0px" }
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) obs.observe(el);
    }
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clau]);
  return actiu;
}

/**
 * Índex de l'informe: `select` fixat a dalt a mòbil i columna lateral fixada a
 * `lg`, amb la secció activa (`aria-current="location"`). Envolta el contingut.
 */
export function SeccioNav({
  seccions,
  prefix,
  label,
  children,
}: {
  seccions: EntradaIndex[];
  /** Prefix dels ids de les seccions («prev-», «concl-») */
  prefix: string;
  label: string;
  children: React.ReactNode;
}) {
  const ids = seccions.map((s) => `${prefix}${s.clau}`);
  const actiu = useSeccioActiva(ids);
  return (
    <>
      <div className="lg:hidden sticky top-[48px] z-[5] -mx-16 px-16 py-6 bg-background/95 border-b border-border print:hidden">
        <label className="block">
          <span className="sr-only">Ves a la secció</span>
          <select
            value={actiu ? actiu.slice(prefix.length) : ""}
            onChange={(e) => e.target.value && anarA(`${prefix}${e.target.value}`)}
            className="w-full h-[40px] px-10 bg-surface border border-border rounded-small text-[13px] text-text-primary focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none"
          >
            <option value="" disabled>
              Ves a la secció…
            </option>
            {seccions.map((s) => (
              <option key={s.clau} value={s.clau}>
                {s.confidencial ? "🔒 " : ""}
                {s.label}
                {s.n ? ` (${s.n})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="lg:grid lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-20 items-start">
        <nav aria-label={label} className="hidden lg:block sticky top-[72px] max-h-[calc(100vh-96px)] overflow-y-auto overscroll-contain pr-2 print:hidden">
          <p className={`${ETIQUETA} px-8 mb-6`}>Índex</p>
          <ul className="space-y-1">
            {seccions.map((s) => {
              const id = `${prefix}${s.clau}`;
              const on = actiu === id;
              return (
                <li key={s.clau}>
                  <a
                    href={`#${id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      anarA(id);
                    }}
                    aria-current={on ? "location" : undefined}
                    className={`flex items-center gap-6 px-8 min-h-[30px] rounded-small text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      on ? "bg-brand-light text-brand font-semibold" : "text-text-secondary hover:text-text-primary hover:bg-surface"
                    }`}
                  >
                    {s.confidencial && <Lock size={11} className="shrink-0 text-orange-700" aria-label="Confidencial" />}
                    <span className="flex-1 min-w-0 truncate">{s.label}</span>
                    {s.alerta && <span className="w-[6px] h-[6px] rounded-full bg-amber-500 shrink-0" role="img" aria-label="Requereix atenció" />}
                    {!!s.n && <span className="text-[10px] font-bold tabular-nums text-text-tertiary">{s.n}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="space-y-16 min-w-0 mt-14 lg:mt-0">{children}</div>
      </div>
    </>
  );
}

/** Avisos de validació de l'informe (ids corregits o descartats) */
export function AvisosValidacio({ avisos }: { avisos: Array<{ missatge: string }> | undefined }) {
  if (!avisos?.length) return null;
  return (
    <Desplegable
      to="amber"
      icon={<AlertTriangle size={14} className="text-amber-700 shrink-0" aria-hidden />}
      titol={
        <span className="text-amber-900">
          {avisos.length} {avisos.length === 1 ? "avís de validació" : "avisos de validació"}{" "}
          <span className="font-normal">(referències o camps que Clio ha corregit o descartat)</span>
        </span>
      }
    >
      <ul className="space-y-3 text-[12px] text-amber-900 max-h-[240px] overflow-y-auto">
        {avisos.map((a, i) => (
          <li key={i} className="break-words">
            · {a.missatge}
          </li>
        ))}
      </ul>
    </Desplegable>
  );
}

// ─── Qui ─────────────────────────────────────────────────────────────────────

export interface QuiResolt {
  nom: string;
  /** Color d'identitat (avatar) */
  color: string;
  bandol: Bandol | null;
  participant: ParticipantReunio | null;
  /** Bloc de parlants */
  grup: GrupParlants | null;
  nosaltres: boolean;
  /** Només és un bloc (sense persona) */
  nomesBloc: boolean;
}

export function colorParticipant(p: ParticipantReunio): string {
  return p.color || BANDOL_COLOR[p.bandol];
}

export function inicials(nom: string): string {
  const parts = nom.replace(/[«»"()]/g, "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

export function resolQui(ctx: CtxInformeReunio, qui: (QuiReunio & { bandol?: Bandol }) | null | undefined): QuiResolt | null {
  if (!qui) return null;
  const p = (qui.participantId && ctx.participants.get(qui.participantId)) || (qui.regidorId && ctx.perRegidor.get(qui.regidorId)) || null;
  const grupId = qui.grupParlantsId ?? p?.grupParlantsId ?? null;
  const grup = grupId ? ctx.grups.get(grupId) ?? null : null;
  if (p) {
    return { nom: p.nom, color: colorParticipant(p), bandol: p.bandol, participant: p, grup, nosaltres: p.bandol === "NOSALTRES", nomesBloc: false };
  }
  const bandol = qui.bandol ?? grup?.bandol ?? (qui.nosaltres ? "NOSALTRES" : null);
  if (qui.nom) {
    return { nom: qui.nom, color: bandol ? BANDOL_COLOR[bandol] : "#64748b", bandol, participant: null, grup, nosaltres: !!qui.nosaltres || bandol === "NOSALTRES", nomesBloc: false };
  }
  if (grup) return { nom: grup.nom, color: grup.color, bandol: grup.bandol, participant: null, grup, nosaltres: grup.bandol === "NOSALTRES", nomesBloc: true };
  if (qui.nosaltres) return { nom: "Nosaltres", color: BANDOL_COLOR.NOSALTRES, bandol: "NOSALTRES", participant: null, grup: null, nosaltres: true, nomesBloc: true };
  return null;
}

export function useQui(qui: (QuiReunio & { bandol?: Bandol }) | null | undefined): QuiResolt | null {
  return resolQui(useCtxInformeReunio(), qui);
}

export function AvatarParticipant({ nom, color, size = 24, bloc = false }: { nom: string; color: string; size?: number; bloc?: boolean }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)), backgroundColor: color }}
      className="inline-flex items-center justify-center rounded-full text-white font-semibold shrink-0 select-none"
    >
      {bloc ? <Users size={Math.round(size * 0.5)} /> : inicials(nom)}
    </span>
  );
}

/** Bloc de parlants: quadradet del color del bloc + nom (mai només color) */
export function BlocXip({ grup, className = "" }: { grup: GrupParlants | null | undefined; className?: string }) {
  if (!grup) return null;
  return (
    <span className={`inline-flex items-center gap-4 min-w-0 text-[11px] font-semibold text-text-secondary ${className}`} title={`Bloc: ${grup.nom}`}>
      <span className="w-[9px] h-[9px] rounded-[2px] shrink-0 border border-black/5" style={{ backgroundColor: grup.color }} aria-hidden />
      <span className="truncate">{grup.nom}</span>
    </span>
  );
}

/** Persona o bloc resolt: avatar amb el color d'identitat, nom i bloc */
export function QuiXip({
  qui,
  size = 22,
  ambBloc = true,
  detall,
  className = "",
}: {
  qui: (QuiReunio & { bandol?: Bandol }) | null | undefined;
  size?: number;
  ambBloc?: boolean;
  /** Text secundari (càrrec, rol...) */
  detall?: React.ReactNode;
  className?: string;
}) {
  const r = useQui(qui);
  if (!r) return null;
  const carrec = detall ?? r.participant?.carrec ?? null;
  return (
    <span className={`inline-flex items-center gap-6 min-w-0 max-w-full ${className}`}>
      <AvatarParticipant nom={r.nom} color={r.color} size={size} bloc={r.nomesBloc} />
      <span className="min-w-0 flex flex-wrap items-center gap-x-6 gap-y-1">
        <span className="text-[12px] font-semibold text-text-primary truncate">{r.nom}</span>
        {r.nosaltres && !r.nomesBloc && <span className="text-[9px] font-bold uppercase tracking-wide text-brand">nostre</span>}
        {ambBloc && r.grup && !r.nomesBloc && <BlocXip grup={r.grup} />}
        {ambBloc && !r.grup && r.bandol && !r.nomesBloc && <span className="text-[11px] text-text-secondary">{BANDOL_LABEL[r.bandol]}</span>}
        {carrec && <span className="text-[11px] text-text-secondary truncate">· {carrec}</span>}
      </span>
    </span>
  );
}

// ─── Temps ───────────────────────────────────────────────────────────────────

/** Moment de la gravació de la reunió: botó que salta el reproductor */
export function TempsXip({ segons, className = "", label }: { segons: number | null | undefined; className?: string; label?: string }) {
  const { onSeek } = useCtxInformeReunio();
  if (segons == null || !Number.isFinite(segons)) return null;
  const t = fmtTemps(segons);
  const cls = `inline-flex items-center gap-3 min-h-[22px] px-6 rounded-pill border text-[11px] font-semibold tabular-nums whitespace-nowrap ${className}`;
  if (!onSeek) {
    return (
      <span className={`${cls} border-border bg-background text-text-secondary`} title="Moment de la gravació">
        <PlayCircle size={11} aria-hidden /> {t}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onSeek(Math.floor(segons))}
      aria-label={label ?? `Escolta la reunió al minut ${t}`}
      title="Escolta aquest moment"
      className={`${cls} relative border-brand/25 bg-brand-light/60 text-brand hover:border-brand/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 after:absolute after:-inset-y-6 after:inset-x-0 after:content-['']`}
    >
      <PlayCircle size={11} aria-hidden /> {t}
    </button>
  );
}

// ─── Fonts ───────────────────────────────────────────────────────────────────

export const TIPUS_FONT_REUNIO_LABEL: Record<(typeof TIPUS_FONT_REUNIO)[number], string> = {
  TRANSCRIPCIO: "Transcripció",
  ACTA: "Acta",
  NOTES: "Notes",
  RECURS: "Recurs",
  FITXA: "Fitxa de la reunió",
  PREVIA: "Anàlisi prèvia",
  PLE: "Ple",
  INTERVENCIO: "Intervenció",
  DECRET: "Decret",
  JUNTA_ACORD: "Acord de JGL",
  COMPROMIS: "Compromís",
  CONEIXEMENT: "Base de Coneixement",
  MOCIO: "Moció",
  PREPARACIO: "Preparació del ple",
  REUNIO: "Reunió anterior",
  PERFIL: "Perfil",
  FITXA_REGIDOR: "Fitxa del regidor",
  WEB: "Web",
  ALTRE: "Altra font",
};

function textFont(f: RefFontReunio): string {
  const base = f.titol || TIPUS_FONT_REUNIO_LABEL[f.tipus];
  const parts = [f.data ? fmtDataReunio(f.data) : null, f.tipus !== "TRANSCRIPCIO" && f.inici != null ? fmtTemps(f.inici) : null].filter(Boolean);
  return parts.length ? `${base} · ${parts.join(" · ")}` : base;
}

const XIP_FONT = "inline-flex items-center gap-4 max-w-full min-h-[22px] px-6 rounded-pill border text-[11px] font-medium";

export function FontXip({ font }: { font: RefFontReunio }) {
  const { hrefFont } = useCtxInformeReunio();
  if (font.tipus === "TRANSCRIPCIO" && font.inici != null) return <TempsXip segons={font.inici} />;
  const text = textFont(font);
  const href = hrefFont?.(font) ?? (font.tipus === "WEB" && font.url ? font.url : null);
  const titol = font.cita ? `«${font.cita}»` : `${TIPUS_FONT_REUNIO_LABEL[font.tipus]}${font.id ? ` · ${font.id}` : ""}`;
  if (!href) {
    return (
      <span className={`${XIP_FONT} border-border bg-background text-text-secondary`} title={titol}>
        <FileText size={10} className="shrink-0" aria-hidden />
        <span className="truncate">{text}</span>
      </span>
    );
  }
  const extern = /^https?:\/\//.test(href);
  return (
    <a
      href={href}
      {...(extern ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      title={titol}
      className={`${XIP_FONT} border-brand/20 bg-brand-light/50 text-brand hover:border-brand/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`}
    >
      {font.inici != null ? <PlayCircle size={10} className="shrink-0" aria-hidden /> : <FileText size={10} className="shrink-0" aria-hidden />}
      <span className="truncate">{text}</span>
      {extern && <ExternalLink size={9} className="shrink-0" aria-hidden />}
      {extern && <span className="sr-only">(s&apos;obre en una pestanya nova)</span>}
    </a>
  );
}

/** Llista de fonts en xips; amb `ambCites` mostra també les cites literals */
export function FontsLlista({ fonts, className = "", ambCites = false }: { fonts: RefFontReunio[] | undefined; className?: string; ambCites?: boolean }) {
  if (!fonts?.length) return null;
  const cites = ambCites ? fonts.filter((f) => f.cita) : [];
  return (
    <div className={`min-w-0 ${className}`}>
      <ul className="flex flex-wrap items-center gap-4" aria-label="Fonts">
        {fonts.map((f, i) => (
          <li key={`${f.tipus}-${f.id ?? i}-${i}`} className="min-w-0 max-w-full">
            <FontXip font={f} />
          </li>
        ))}
      </ul>
      {cites.length > 0 && (
        <div className="mt-6 space-y-4">
          {cites.map((f, i) => (
            <blockquote key={i} className="border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-secondary leading-relaxed">
              «{f.cita}»
            </blockquote>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Cites ───────────────────────────────────────────────────────────────────

export function CitaReunio({ text, qui, inici, nota }: { text: string; qui?: QuiReunio | null; inici?: number | null; nota?: React.ReactNode }) {
  return (
    <figure className="rounded-small border-l-[3px] border-slate-300 bg-background/60 pl-10 pr-8 py-6 min-w-0">
      <blockquote className="text-[13px] italic text-text-primary leading-relaxed">
        <Quote size={11} className="inline -mt-2 mr-4 text-text-tertiary" aria-hidden />
        {text}
      </blockquote>
      {(qui || inici != null || nota) && (
        <figcaption className="mt-4 flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
          <QuiXip qui={qui} size={18} ambBloc={false} />
          <TempsXip segons={inici} />
          {nota}
        </figcaption>
      )}
    </figure>
  );
}

// ─── Mesures ─────────────────────────────────────────────────────────────────

/** Barra 0-1 (indicadors del to). `invers` = valors alts són dolents (tensió). */
export function Mesura01({ label, valor, invers = false }: { label: string; valor: number | null | undefined; invers?: boolean }) {
  if (valor == null) return null;
  const v = Math.max(0, Math.min(1, valor));
  const pct = Math.round(v * 100);
  const paraula = v >= 0.67 ? "alta" : v >= 0.34 ? "mitjana" : "baixa";
  const bo = invers ? 1 - v : v;
  const color = bo >= 0.6 ? "bg-emerald-500" : bo >= 0.35 ? "bg-amber-500" : "bg-rose-500";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[110px_minmax(0,1fr)_64px] items-center gap-x-10 gap-y-3">
      <span className="text-[12px] text-text-secondary truncate">{label}</span>
      <span className="sm:hidden text-[12px] font-semibold text-text-primary text-right">{paraula}</span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct} %, ${paraula}`}
        className="col-span-2 sm:col-span-1 h-[8px] rounded-full bg-slate-100 overflow-hidden"
      >
        <span className={`block h-full rounded-full ${color} transition-all motion-reduce:transition-none`} style={{ width: `${pct}%` }} />
      </span>
      <span className="hidden sm:block text-[12px] font-semibold text-text-primary text-right">{paraula}</span>
    </div>
  );
}

/** Barra 0-100 (dimensions d'estil) */
export function Mesura100({ label, valor }: { label: string; valor: number | null | undefined }) {
  if (valor == null) return null;
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[120px_minmax(0,1fr)_36px] items-center gap-x-10 gap-y-3">
      <span className="text-[12px] text-text-secondary truncate">{label}</span>
      <span className="sm:hidden text-[12px] font-bold tabular-nums text-text-primary text-right">{v}</span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        className="col-span-2 sm:col-span-1 h-[6px] rounded-full bg-slate-100 overflow-hidden"
      >
        <span className="block h-full rounded-full bg-brand transition-all motion-reduce:transition-none" style={{ width: `${v}%` }} />
      </span>
      <span className="hidden sm:block text-[12px] font-bold tabular-nums text-text-primary text-right">{v}</span>
    </div>
  );
}

// ─── Etiquetes comunes ───────────────────────────────────────────────────────

type AccioSeguiment = (typeof ACCIO_SEGUIMENT)[number];
export const ACCIO_SEGUIMENT_LABEL: Record<AccioSeguiment, string> = {
  ...ACCIO_RECOMANADA_LABEL,
  REUNIO_SEGUIMENT: "Reunió de seguiment",
  CORREU: "Correu",
  TRUCADA: "Trucada",
  DOCUMENT_INTERN: "Document intern",
};

export function AccioSeguimentXip({ accio }: { accio: AccioSeguiment | undefined }) {
  if (!accio) return null;
  const color: ColorUI = /PREGUNTA|PREC/.test(accio) ? "sky" : /MOCIO|ESMENA/.test(accio) ? "emerald" : /PREMSA|XARXES/.test(accio) ? "amber" : /RECURS|DENUNCIA|SINDICATURA/.test(accio) ? "rose" : accio === "SEGUIMENT" || accio === "ALTRE" ? "slate" : "indigo";
  return (
    <Xip color={color} size="xs">
      {ACCIO_SEGUIMENT_LABEL[accio]}
    </Xip>
  );
}

/** Caixa de color amb títol i contingut (línies vermelles, què podem cedir...) */
export function Caixa({ titol, to, children, className = "" }: { titol: string; to: ColorUI; children: React.ReactNode; className?: string }) {
  const c = CLASSES_COLOR[to];
  return (
    <div className={`rounded-small border px-12 py-10 min-w-0 ${c.border} ${c.bg} ${className}`}>
      <p className={`text-[10px] font-bold uppercase tracking-[1.5px] mb-6 ${c.text}`}>{titol}</p>
      {children}
    </div>
  );
}

/** Termini: data ISO amb estat (vençut en vermell) o expressió lliure */
export function TerminiText({ termini, buit = true }: { termini: string | null | undefined; buit?: boolean }) {
  if (!termini) {
    if (!buit) return null;
    return (
      <span className="inline-flex flex-wrap items-center gap-4">
        <span className="text-[12px] italic text-text-secondary">Sense termini</span>
        <Xip color="amber" size="xs">
          Demaneu-ne un
        </Xip>
      </span>
    );
  }
  if (esDataISO(termini)) {
    const v = esVencut(termini);
    return (
      <span className={`inline-flex items-center gap-3 text-[11px] font-semibold px-6 py-[1px] rounded-pill border whitespace-nowrap ${v ? "bg-red-50 text-red-700 border-red-200" : "bg-background text-text-primary border-border"}`}>
        {v && <AlertTriangle size={10} aria-hidden />}
        {fmtDataReunio(termini)}
        {v && <span className="sr-only">(vençut)</span>}
      </span>
    );
  }
  return <span className="text-[12px] text-text-primary">{termini}</span>;
}

/** Color de cada postura (matriu de posicions, previsions) */
export const COLOR_POSTURA: Record<(typeof POSTURA)[number], ColorUI> = {
  A_FAVOR: "emerald",
  EN_CONTRA: "rose",
  AMBIGUA: "amber",
  CANVIANT: "violet",
  CONDICIONADA: "sky",
  NO_ES_POSICIONA: "slate",
};
