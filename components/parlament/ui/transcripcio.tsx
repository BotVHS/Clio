"use client";

/**
 * Transcripció pròpia (WhisperX + identificació de parlants + correcció amb
 * Qwen): xips de confiança, etiquetatge de parlants amb avatars, visor de
 * correccions (text cru vs corregit), interruptor de la transcripció oficial
 * (aparcada) i fases del pipeline. View models independents de l'API.
 */

import { useId, useMemo, useState } from "react";
import { AudioLines, Check, Eye, EyeOff, Play, Sparkles, UserRoundCheck, UserRoundSearch, Wand2 } from "lucide-react";
import { StatusBadge, type Tone } from "./badges";
import { PersonAvatar } from "./avatar";
import { SegmentedControl } from "./navigation";
import { EmptyState } from "./states";
import { controlCls } from "../tauler/ui";
import type { FaseJob, JobEstat } from "./jobs";
import { formatDurada, formatNum, formatPct } from "./viz/format";

// ─── Fases i estats del pipeline ──────────────────────────────────────────────

/** Fases del pipeline de transcripció pròpia, en ordre. */
export const FASES_TRANSCRIPCIO = [
  { key: "CUA", label: "A la cua" },
  { key: "AUDIO", label: "Àudio" },
  { key: "GPU", label: "GPU" },
  { key: "TRANSCRIPCIO", label: "Transcripció" },
  { key: "PARLANTS", label: "Parlants" },
  { key: "CORRECCIO", label: "Correcció (Qwen)" },
] as const;

export type FaseTranscripcioKey = (typeof FASES_TRANSCRIPCIO)[number]["key"];

/** Estat de l'API (PENDENT, EXTRAIENT, ENVIAT, TRANSCRIVINT, IDENTIFICANT, CORREGINT, COMPLETAT...) → fase actual. */
const ESTAT_A_FASE: Record<string, FaseTranscripcioKey> = {
  PENDENT: "CUA",
  EXTRAIENT: "AUDIO",
  ENVIAT: "GPU",
  TRANSCRIVINT: "TRANSCRIPCIO",
  ALINEANT: "PARLANTS",
  IDENTIFICANT: "PARLANTS",
  DIARITZANT: "PARLANTS",
  CORREGINT: "CORRECCIO",
};

/** Estat de l'API → estat genèric de feina. */
export function jobEstatTranscripcio(estat: string): JobEstat {
  const e = estat.toUpperCase();
  if (e === "PENDENT") return "queued";
  if (e in ESTAT_A_FASE) return "running";
  if (e === "COMPLETAT" || e === "CORREGIT" || e === "REVISAT") return "done";
  if (e === "ERROR") return "error";
  if (e === "CANCELLAT") return "cancelled";
  if (e === "PAUSAT") return "paused";
  return "idle";
}

/**
 * Fases per a <JobPhases>. `revisio`: estat de la revisió amb Qwen (PENDENT,
 * EN_CURS, PROPOSTA, APLICADA, ERROR, CANCELLAT o null si no s'ha demanat);
 * `correccio: false` omet la fase; `detall` afegeix text sota la fase actual.
 */
export function fasesTranscripcio(
  estat: string,
  opts: { correccio?: boolean; revisio?: string | null; detall?: string | null } = {}
): FaseJob[] {
  const e = estat.toUpperCase();
  const rev = (opts.revisio ?? "").toUpperCase();
  const actual = ESTAT_A_FASE[e];
  const idx = actual ? FASES_TRANSCRIPCIO.findIndex((f) => f.key === actual) : -1;
  const complet = e === "COMPLETAT" || e === "CORREGIT" || e === "REVISAT";
  return FASES_TRANSCRIPCIO.map((f, i) => {
    let st: FaseJob["estat"] = "pendent";
    let detail: string | null = null;
    if (f.key === "CORRECCIO") {
      if (opts.correccio === false) st = "omesa";
      else if (e === "CORREGIT" || e === "REVISAT" || rev === "APLICADA") st = "fet";
      else if (complet && (rev === "PENDENT" || rev === "EN_CURS")) st = "actual";
      else if (complet && rev === "PROPOSTA") {
        st = "actual";
        detail = "Proposta per revisar";
      } else if (complet && rev === "ERROR") st = "error";
      else if (e === "CORREGINT") st = "actual";
    } else if (complet) st = "fet";
    else if (e === "ERROR") st = i < Math.max(0, idx) ? "fet" : i === Math.max(0, idx) ? "error" : "pendent";
    else if (idx >= 0) st = i < idx ? "fet" : i === idx ? "actual" : "pendent";
    if (st === "actual" && !detail) detail = opts.detall ?? null;
    return { key: f.key, label: f.label, estat: st, detail };
  });
}

// ─── Confiança ────────────────────────────────────────────────────────────────

export const METODES_IDENTIFICACIO: Record<string, string> = {
  TEXT: "Coincidència amb el DSPC",
  CANAL: "Canal Parlament (torns per orador)",
  MENCIO: "Menció «té la paraula»",
  PRESIDENCIA: "Presidència de la sessió",
  VEU: "Empremta de veu",
  QWEN: "Inferit per Qwen",
  LLM: "Inferit per IA",
  MANUAL: "Assignat manualment",
};

export function toConfianca(v: number): { tone: Tone; label: string } {
  if (v >= 0.85) return { tone: "success", label: "Alta" };
  if (v >= 0.6) return { tone: "warning", label: "Mitjana" };
  return { tone: "danger", label: "Baixa" };
}

/** Xip de confiança (Alta 92 %). `manual` substitueix la confiança per «Manual». */
export function ConfidenceChip({ valor, manual, metode, size = "xs", className = "" }: { valor: number; manual?: boolean; metode?: string | null; size?: "xs" | "sm"; className?: string }) {
  const title = metode ? METODES_IDENTIFICACIO[metode] ?? metode : undefined;
  if (manual) {
    return (
      <StatusBadge tone="brand" size={size} title={title ?? "Assignat manualment"} icon={<UserRoundCheck size={10} aria-hidden />} className={className}>
        Manual
      </StatusBadge>
    );
  }
  const c = toConfianca(valor);
  return (
    <StatusBadge tone={c.tone} size={size} title={title} className={`tabular-nums ${className}`}>
      <span className="sr-only">Confiança </span>
      {c.label} {formatPct(valor)}
    </StatusBadge>
  );
}

// ─── Etiquetatge de parlants ──────────────────────────────────────────────────

export interface PersonaOpcio {
  clau: string;
  nom: string;
  foto?: string | null;
  color?: string | null;
  /** Sigla del grup o «Govern» */
  grup?: string | null;
  carrec?: string | null;
}

export interface ParlantView {
  /** Etiqueta de la diarització («SPEAKER_03») */
  speaker: string;
  /** Nom mostrat de l'etiqueta («Parlant 4») */
  label: string;
  /** Segons totals de parla */
  segons: number;
  intervencions: number;
  /** Frase representativa per reconèixer la veu */
  mostra?: string | null;
  /** Segon del primer torn (per escoltar-lo) */
  primerTorn?: number | null;
  assignat?: PersonaOpcio | null;
  confianca: number;
  metode?: string | null;
  manual?: boolean;
  /** Candidats alternatius ordenats per confiança */
  suggeriments?: Array<PersonaOpcio & { confianca: number }>;
}

type FiltreParlants = "tots" | "pendents" | "dubtosos";

/**
 * Llista per identificar els parlants d'una transcripció: avatar, temps de
 * parla, mostra de text, persona assignada, confiança i suggeriments.
 * `onAssign(speaker, clau | null)` desa la correcció (null = treu-la).
 */
export function SpeakerLabeller({
  parlants,
  persones,
  onAssign,
  onListen,
  canEdit,
  busy,
  llindar = 0.6,
  className = "",
}: {
  parlants: ParlantView[];
  persones: PersonaOpcio[];
  onAssign?: (speaker: string, clau: string | null) => void;
  onListen?: (p: ParlantView) => void;
  canEdit?: boolean;
  /** Speaker amb una petició en vol */
  busy?: string | null;
  /** Confiança per sota de la qual un parlant es considera dubtós */
  llindar?: number;
  className?: string;
}) {
  const [filtre, setFiltre] = useState<FiltreParlants>("tots");
  const totalSeg = parlants.reduce((s, p) => s + p.segons, 0) || 1;
  const identificats = parlants.filter((p) => p.assignat);
  const segIdent = identificats.reduce((s, p) => s + p.segons, 0);
  const pendents = parlants.filter((p) => !p.assignat).length;
  const dubtosos = parlants.filter((p) => p.assignat && !p.manual && p.confianca < llindar).length;
  const llista = [...parlants]
    .sort((a, b) => b.segons - a.segons)
    .filter((p) => (filtre === "pendents" ? !p.assignat : filtre === "dubtosos" ? p.assignat && !p.manual && p.confianca < llindar : true));

  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-12 gap-y-10">
        <div className="min-w-0">
          <p className="text-[13px] text-text-primary">
            <span className="font-semibold tabular-nums">{identificats.length}</span>
            <span className="text-text-secondary"> de {parlants.length} parlants identificats</span>
          </p>
          <p className="text-[11px] text-text-tertiary mt-2 tabular-nums">{formatPct(segIdent / totalSeg)} del temps de parla atribuït</p>
        </div>
        <SegmentedControl<FiltreParlants>
          size="sm"
          label="Filtra els parlants"
          value={filtre}
          onChange={setFiltre}
          options={[
            { value: "tots", label: "Tots", count: parlants.length },
            { value: "pendents", label: "Sense identificar", count: pendents },
            { value: "dubtosos", label: "Dubtosos", count: dubtosos },
          ]}
        />
      </div>
      <div className="mt-10 h-[6px] w-full rounded-full bg-slate-100 overflow-hidden flex" aria-hidden>
        {[...parlants]
          .sort((a, b) => b.segons - a.segons)
          .map((p) => (
            <span
              key={p.speaker}
              title={`${p.assignat?.nom ?? p.label}: ${formatDurada(p.segons)}`}
              className="h-full border-r border-white last:border-r-0"
              style={{ width: `${(p.segons / totalSeg) * 100}%`, background: p.assignat ? p.assignat.color ?? "#64748b" : "#cbd5e1" }}
            />
          ))}
      </div>

      {llista.length === 0 ? (
        <EmptyState
          compact
          className="mt-12"
          icon={<UserRoundCheck size={16} />}
          title={filtre === "pendents" ? "Tots els parlants estan identificats" : "Cap parlant dubtós"}
          text="Pots tornar a la llista completa per revisar les assignacions."
          action={
            <button type="button" onClick={() => setFiltre("tots")} className="text-[12px] font-semibold text-brand hover:underline">
              Mostra&apos;ls tots
            </button>
          }
        />
      ) : (
        <ul className="mt-12 rounded-card border border-border divide-y divide-border bg-surface" aria-label="Parlants de la transcripció">
          {llista.map((p) => {
            const dubtos = p.assignat && !p.manual && p.confianca < llindar;
            const ocupat = busy === p.speaker;
            return (
              <li key={p.speaker} className={`px-12 sm:px-14 py-12 ${!p.assignat ? "bg-amber-50/40" : ""}`} aria-busy={ocupat || undefined}>
                <div className="flex items-start gap-12">
                  <div className="relative shrink-0">
                    {p.assignat ? (
                      <PersonAvatar nom={p.assignat.nom} foto={p.assignat.foto} color={p.assignat.color ?? "#64748b"} size={40} />
                    ) : (
                      <span className="w-[40px] h-[40px] rounded-full border-2 border-dashed border-slate-300 bg-surface flex items-center justify-center text-text-tertiary" aria-hidden>
                        <UserRoundSearch size={17} />
                      </span>
                    )}
                    <span className="absolute -bottom-[3px] -right-[5px] h-[16px] min-w-[22px] px-3 rounded-pill bg-slate-800 text-white text-[9px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white" aria-hidden>
                      {p.label.replace(/^\D+/, "P")}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
                      <p className="text-[13px] font-semibold text-text-primary truncate max-w-full">
                        {p.assignat ? p.assignat.nom : <span className="text-amber-800">Sense identificar</span>}
                      </p>
                      {p.assignat?.grup && <span className="text-[11px] font-medium text-text-secondary">{p.assignat.grup}</span>}
                      {p.assignat && <ConfidenceChip valor={p.confianca} manual={p.manual} metode={p.metode} />}
                      {dubtos && <StatusBadge tone="warning" size="xs">Revisa-ho</StatusBadge>}
                    </div>
                    <p className="text-[11px] text-text-tertiary mt-2 tabular-nums">
                      {p.label} · {formatDurada(p.segons)} · {p.intervencions === 1 ? "1 torn" : `${formatNum(p.intervencions)} torns`}
                      {p.metode && !p.manual && p.assignat ? ` · ${METODES_IDENTIFICACIO[p.metode] ?? p.metode}` : ""}
                    </p>
                    {p.mostra && (
                      <blockquote className="mt-6 text-[12px] text-text-secondary leading-relaxed border-l-2 border-slate-200 pl-8 line-clamp-2">«{p.mostra}»</blockquote>
                    )}
                    {canEdit && !p.manual && p.suggeriments && p.suggeriments.length > 0 && (
                      <div className="mt-8 flex flex-wrap items-center gap-6">
                        <span className="text-[11px] text-text-tertiary">{p.assignat ? "Alternatives:" : "Suggeriments:"}</span>
                        {p.suggeriments.slice(0, 3).map((s) => (
                          <button
                            key={s.clau}
                            type="button"
                            disabled={ocupat}
                            onClick={() => onAssign?.(p.speaker, s.clau)}
                            className="inline-flex items-center gap-5 h-[26px] pl-3 pr-8 rounded-pill border border-border bg-surface text-[11px] font-medium text-text-primary hover:border-brand/40 hover:bg-brand-light/50 transition-colors disabled:opacity-50"
                          >
                            <PersonAvatar nom={s.nom} foto={s.foto} color={s.color ?? "#64748b"} size={20} ring="none" />
                            {s.nom}
                            <span className="text-text-tertiary tabular-nums">{formatPct(s.confianca)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {onListen && p.primerTorn != null && (
                    <button
                      type="button"
                      onClick={() => onListen(p)}
                      aria-label={`Escolta ${p.label}`}
                      title="Escolta el primer torn"
                      className="w-[32px] h-[32px] rounded-full border border-border bg-surface flex items-center justify-center text-text-secondary hover:text-brand hover:border-brand/40 transition-colors shrink-0"
                    >
                      <Play size={13} aria-hidden />
                    </button>
                  )}
                </div>
                {canEdit && (
                  <div className="mt-10 sm:ml-[52px] flex flex-wrap items-center gap-8">
                    <select
                      aria-label={`Persona de ${p.label}`}
                      className={`${controlCls} !h-[34px] sm:max-w-[320px]`}
                      value={p.manual ? p.assignat?.clau ?? "" : ""}
                      disabled={ocupat}
                      onChange={(e) => onAssign?.(p.speaker, e.target.value || null)}
                    >
                      <option value="">{p.manual ? "Treu l'assignació manual" : p.assignat ? `Automàtic: ${p.assignat.nom}` : "Tria qui parla…"}</option>
                      {persones.map((x) => (
                        <option key={x.clau} value={x.clau}>
                          {x.nom}
                          {x.grup ? ` (${x.grup})` : ""}
                        </option>
                      ))}
                    </select>
                    {p.assignat && !p.manual && (
                      <button
                        type="button"
                        disabled={ocupat}
                        onClick={() => onAssign?.(p.speaker, p.assignat!.clau)}
                        className="inline-flex items-center gap-5 h-[32px] px-10 rounded-small text-[12px] font-semibold text-emerald-700 hover:bg-emerald-50 transition-colors disabled:opacity-50"
                      >
                        <Check size={13} aria-hidden /> Confirma
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ─── Diff de correcció ────────────────────────────────────────────────────────

export type DiffOp = { t: "eq" | "del" | "ins"; v: string };

/** Converteix el diff del servidor ({ tipus: "=" | "-" | "+", text }) al format del visor. */
export function deTrosDiff(trossos: Array<{ tipus: "=" | "-" | "+"; text: string }>): DiffOp[] {
  const t = { "=": "eq", "-": "del", "+": "ins" } as const;
  return trossos.map((x) => ({ t: t[x.tipus], v: x.text }));
}

/** Separa en paraules conservant els espais (per reconstruir el text). */
function tokens(s: string): string[] {
  return s.match(/\s+|[^\s]+/g) ?? [];
}

/**
 * Diff per paraules (LCS). Per a textos molt llargs (> 2.500 paraules per
 * banda) es fa per paràgrafs perquè el cost quadràtic no bloquegi la pàgina.
 */
export function diffParaules(a: string, b: string): DiffOp[] {
  const pa = a.split(/\n{2,}/);
  const pb = b.split(/\n{2,}/);
  if (pa.length > 1 && pa.length === pb.length) {
    const out: DiffOp[] = [];
    pa.forEach((p, i) => {
      if (i > 0) out.push({ t: "eq", v: "\n\n" });
      out.push(...diffTokens(tokens(p), tokens(pb[i])));
    });
    return out;
  }
  return diffTokens(tokens(a), tokens(b));
}

function diffTokens(x: string[], y: string[]): DiffOp[] {
  const n = x.length;
  const m = y.length;
  if (n * m > 6_000_000) {
    return [{ t: "del", v: x.join("") }, { t: "ins", v: y.join("") }];
  }
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops: DiffOp[] = [];
  const push = (t: DiffOp["t"], v: string) => {
    const last = ops[ops.length - 1];
    if (last && last.t === t) last.v += v;
    else ops.push({ t, v });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      push("eq", x[i]);
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push("del", x[i++]);
    else push("ins", y[j++]);
  }
  while (i < n) push("del", x[i++]);
  while (j < m) push("ins", y[j++]);
  return ops;
}

type ModeDiff = "unificat" | "costat" | "corregit";

/**
 * Visor de correccions: text cru de WhisperX vs text corregit per Qwen.
 * Modes: unificat (esborrats ratllats + afegits subratllats), costat a costat
 * (apilat a mòbil) i només el text corregit.
 */
export function CorrectionDiff({
  original,
  corregit,
  titolOriginal = "WhisperX (cru)",
  titolCorregit = "Corregit amb Qwen",
  ops: opsExterns,
  modeInicial = "unificat",
  onAccepta,
  onRebutja,
  className = "",
}: {
  original: string;
  corregit: string;
  titolOriginal?: string;
  titolCorregit?: string;
  /** Diff ja calculat (p. ex. pel servidor, vegeu deTrosDiff); si no, es calcula per paraules */
  ops?: DiffOp[];
  modeInicial?: ModeDiff;
  /** Accions de revisió (opcionals) */
  onAccepta?: () => void;
  onRebutja?: () => void;
  className?: string;
}) {
  const [mode, setMode] = useState<ModeDiff>(modeInicial);
  const ops = useMemo(() => opsExterns ?? diffParaules(original, corregit), [opsExterns, original, corregit]);
  const canvis = ops.filter((o) => o.t !== "eq" && o.v.trim()).length;
  const paraulesCanviades = ops.filter((o) => o.t === "del" && o.v.trim()).reduce((s, o) => s + o.v.trim().split(/\s+/).length, 0);
  const totalParaules = original.trim() ? original.trim().split(/\s+/).length : 0;

  const del = "bg-red-50 text-red-800 line-through decoration-red-400/70 rounded-[3px] px-[1px]";
  const ins = "bg-emerald-50 text-emerald-900 underline decoration-emerald-500/60 underline-offset-2 rounded-[3px] px-[1px]";
  const text = "text-[13px] leading-[1.75] text-text-primary whitespace-pre-wrap break-words";

  return (
    <div className={`rounded-card border border-border bg-surface min-w-0 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-12 gap-y-8 px-14 sm:px-16 py-10 border-b border-border">
        <span className="inline-flex items-center gap-6 text-[12px] font-semibold text-text-primary">
          <Wand2 size={13} className="text-violet-600" aria-hidden /> Correccions
        </span>
        <span className="text-[11px] text-text-secondary tabular-nums">
          {canvis === 0 ? "Cap canvi" : `${formatNum(canvis)} ${canvis === 1 ? "canvi" : "canvis"}`}
          {totalParaules > 0 && canvis > 0 && ` · ${formatPct(Math.min(1, paraulesCanviades / totalParaules))} de les paraules`}
        </span>
        <span className="hidden sm:inline-flex items-center gap-10 text-[11px] text-text-tertiary" aria-hidden>
          <span className="inline-flex items-center gap-4"><span className={`${del} no-underline`}>abc</span> eliminat</span>
          <span className="inline-flex items-center gap-4"><span className={ins}>abc</span> afegit</span>
        </span>
        <SegmentedControl<ModeDiff>
          size="sm"
          className="ml-auto"
          label="Mode de visualització"
          value={mode}
          onChange={setMode}
          options={[
            { value: "unificat", label: "Unificat" },
            { value: "costat", label: "Costat a costat" },
            { value: "corregit", label: "Final" },
          ]}
        />
      </div>

      {mode === "unificat" && (
        <p className={`${text} px-14 sm:px-16 py-12`}>
          {ops.map((o, i) =>
            o.t === "eq" ? (
              <span key={i}>{o.v}</span>
            ) : o.t === "del" ? (
              <del key={i} className={del}>
                <span className="sr-only">[eliminat: </span>
                {o.v}
                <span className="sr-only">]</span>
              </del>
            ) : (
              <ins key={i} className={ins}>
                <span className="sr-only">[afegit: </span>
                {o.v}
                <span className="sr-only">]</span>
              </ins>
            )
          )}
        </p>
      )}
      {mode === "costat" && (
        <div className="grid md:grid-cols-2 md:divide-x divide-y md:divide-y-0 divide-border">
          <div className="px-14 sm:px-16 py-12 min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-6 flex items-center gap-6">
              <AudioLines size={11} aria-hidden /> {titolOriginal}
            </p>
            <p className={text}>
              {ops.filter((o) => o.t !== "ins").map((o, i) => (o.t === "eq" ? <span key={i}>{o.v}</span> : <del key={i} className={del}>{o.v}</del>))}
            </p>
          </div>
          <div className="px-14 sm:px-16 py-12 min-w-0 bg-violet-50/20">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-violet-700 mb-6 flex items-center gap-6">
              <Sparkles size={11} aria-hidden /> {titolCorregit}
            </p>
            <p className={text}>
              {ops.filter((o) => o.t !== "del").map((o, i) => (o.t === "eq" ? <span key={i}>{o.v}</span> : <ins key={i} className={ins}>{o.v}</ins>))}
            </p>
          </div>
        </div>
      )}
      {mode === "corregit" && <p className={`${text} px-14 sm:px-16 py-12`}>{corregit}</p>}

      {(onAccepta || onRebutja) && (
        <div className="flex flex-wrap items-center justify-end gap-8 px-14 sm:px-16 py-10 border-t border-border bg-background/60 rounded-b-card">
          {onRebutja && (
            <button type="button" onClick={onRebutja} className="h-[32px] px-12 rounded-small text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:bg-surface border border-transparent hover:border-border transition-colors">
              Mantén el text cru
            </button>
          )}
          {onAccepta && (
            <button type="button" onClick={onAccepta} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-brand text-white text-[12px] font-semibold hover:bg-brand-hover transition-colors">
              <Check size={13} aria-hidden /> Accepta la correcció
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Origen i transcripció oficial ────────────────────────────────────────────

export type EstatTranscripcioPropia = "crua" | "corregida" | "revisada" | "en-curs";

/**
 * Píndola d'origen de la transcripció mostrada: pròpia (WhisperX, amb o sense
 * correcció de Qwen) o oficial (aparcada).
 */
export function TranscripcioOrigen({
  font,
  estat,
  model,
  className = "",
}: {
  font: "propia" | "oficial";
  estat?: EstatTranscripcioPropia;
  /** «WhisperX large-v3 · Qwen 2.5» */
  model?: string | null;
  className?: string;
}) {
  if (font === "oficial") {
    return (
      <span className={`inline-flex items-center gap-5 h-[22px] px-8 rounded-pill border border-dashed border-slate-300 bg-slate-50 text-[11px] font-semibold text-slate-700 ${className}`}>
        Transcripció oficial
        <span className="font-normal text-text-tertiary">· aparcada</span>
      </span>
    );
  }
  const ESTATS_ORIGEN = {
    crua: { label: "Sense corregir", cls: "text-amber-800" },
    corregida: { label: "Corregida amb Qwen", cls: "text-violet-700" },
    revisada: { label: "Revisada per l'equip", cls: "text-emerald-700" },
    "en-curs": { label: "Processant…", cls: "text-indigo-700" },
  } as const;
  const e = estat ? ESTATS_ORIGEN[estat] : null;
  return (
    <span title={model ?? undefined} className={`inline-flex items-center gap-5 h-[22px] px-8 rounded-pill border border-violet-200 bg-violet-50 text-[11px] font-semibold text-violet-800 whitespace-nowrap max-w-full min-w-0 ${className}`}>
      <Sparkles size={11} className="shrink-0" aria-hidden />
      <span className="truncate">
        Transcripció pròpia
        {e && <span className={`font-medium ${e.cls}`}> · {e.label}</span>}
      </span>
    </span>
  );
}

/**
 * Interruptor «Mostra la transcripció oficial». La pròpia és la principal; la
 * oficial (DSPC / Canal Parlament) queda aparcada com a referència.
 */
export function OficialToggle({
  value,
  onChange,
  disponible = true,
  detail,
  compact,
  className = "",
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  /** Hi ha transcripció oficial per a aquesta sessió */
  disponible?: boolean;
  /** «DSPC-P 49 · provisional» */
  detail?: string | null;
  compact?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={`flex items-center gap-10 min-w-0 ${compact ? "" : "rounded-small border border-dashed border-slate-300 bg-background/70 px-12 py-8"} ${className}`}>
      <span className="text-text-tertiary shrink-0" aria-hidden>
        {value ? <Eye size={14} /> : <EyeOff size={14} />}
      </span>
      <label htmlFor={id} className="flex-1 min-w-0 cursor-pointer">
        <span className="block text-[12px] font-semibold text-text-primary">
          Transcripció oficial <span className="font-normal text-text-tertiary">(aparcada)</span>
        </span>
        {!compact && (
          <span className="block text-[11px] text-text-secondary truncate">
            {disponible ? detail ?? "Es conserva com a referència; per defecte es mostra la pròpia." : "No n'hi ha per a aquesta sessió."}
          </span>
        )}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={value}
        disabled={!disponible}
        onClick={() => onChange(!value)}
        className={`relative w-[36px] h-[20px] rounded-full shrink-0 transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand/30 disabled:opacity-40 ${
          value ? "bg-slate-700" : "bg-slate-300"
        }`}
      >
        <span className="sr-only">Mostra la transcripció oficial</span>
        <span
          aria-hidden
          className={`absolute top-[2px] left-[2px] w-[16px] h-[16px] rounded-full bg-white shadow-card transition-transform motion-reduce:transition-none ${value ? "translate-x-[16px]" : ""}`}
        />
      </button>
    </div>
  );
}
