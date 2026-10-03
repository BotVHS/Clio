"use client";

/**
 * Peces compartides de la fitxa personal d'un regidor/a: consultes de l'API,
 * context de referències (plens, regidors, grups), enllaços al moment del
 * vídeo i gràfics fets a mà (SVG/CSS, sense dependències), tots amb text
 * alternatiu i respectant `motion-reduce`.
 *
 * Contracte: lib/municipi-regidor-fitxa.ts i lib/municipi-regidor-perfil.ts.
 */

import { createContext, useContext, useId, useMemo } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Play, RotateCcw } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState } from "@/components/municipi/tauler/ui";
import { GRUP_NO_ADSCRIT, type GrupMunicipal, type Regidor } from "@/lib/municipi-grups";
import { hrefFitxaRegidor, hrefMomentPle, type FitxaPleResum, type FitxaResponse } from "@/lib/municipi-regidor-fitxa";
import type { DocumentsResponse, PerfilsResponse } from "@/lib/municipi-regidor-perfil";
import { plensFetch, PlensApiError } from "../usePlens";
import { AvatarRegidor, COLOR_NO_ADSCRIT, COLOR_SENSE_GRUP } from "../regidors-ui";

// ─── API ─────────────────────────────────────────────────────────────────────

export function fitxaKey(slug: string, id: string, ...rest: string[]) {
  return ["municipi-regidor-fitxa", slug, id, ...rest] as const;
}

const noReintentis = (n: number, err: unknown) => !(err instanceof PlensApiError && [403, 404].includes(err.status)) && n < 1;

export function useFitxa(id: string) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: fitxaKey(slug, id),
    queryFn: () => plensFetch<FitxaResponse>(`${apiBase}/plens/regidors/${encodeURIComponent(id)}/fitxa`),
    staleTime: 60_000,
    retry: noReintentis,
  });
}

export function useDocumentsRegidor(id: string) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: fitxaKey(slug, id, "documents"),
    queryFn: () => plensFetch<DocumentsResponse>(`${apiBase}/plens/regidors/${encodeURIComponent(id)}/documents`),
    staleTime: 30_000,
    retry: noReintentis,
  });
}

export function usePerfils(id: string, enabled: boolean) {
  const { slug, apiBase } = useMunicipi();
  return useQuery({
    queryKey: fitxaKey(slug, id, "perfil"),
    queryFn: () => plensFetch<PerfilsResponse>(`${apiBase}/plens/regidors/${encodeURIComponent(id)}/perfil`),
    enabled,
    staleTime: 5_000,
    retry: noReintentis,
    // Sondeig mentre hi ha una anàlisi a la cua o en curs
    refetchInterval: (q) => (q.state.data?.perfils.some((p) => p.estat === "PENDENT" || p.estat === "PROCESSANT") ? 4_000 : false),
  });
}

// ─── Context de referències ──────────────────────────────────────────────────

export interface FitxaRefs {
  basePath: string;
  regidorId: string;
  plens: Map<string, FitxaPleResum>;
  regidors: Map<string, Regidor>;
  grups: Map<string, GrupMunicipal>;
}

const Ctx = createContext<FitxaRefs | null>(null);
export const FitxaRefsProvider = Ctx.Provider;

export function useFitxaRefs(): FitxaRefs {
  const c = useContext(Ctx);
  if (!c) throw new Error("useFitxaRefs fora de FitxaRefsProvider");
  return c;
}

export function useConstruirRefs(data: FitxaResponse | undefined, basePath: string, regidorId: string): FitxaRefs {
  return useMemo(
    () => ({
      basePath,
      regidorId,
      plens: new Map((data?.plens ?? []).map((p) => [p.id, p])),
      regidors: new Map((data?.regidors ?? []).map((r) => [r.id, r])),
      grups: new Map((data?.grups ?? []).map((g) => [g.id, g])),
    }),
    [data, basePath, regidorId]
  );
}

export const GRUP_NO_ADSCRIT_PSEUDO: GrupMunicipal = {
  id: GRUP_NO_ADSCRIT, nom: "No adscrit/a", sigles: "No adscrit/a", color: COLOR_NO_ADSCRIT, govern: false, descripcio: null, web: null, ordre: 9999, actiu: true,
};

export function grupDe(refs: FitxaRefs, id: string | null | undefined): GrupMunicipal | null {
  if (!id) return null;
  if (id === GRUP_NO_ADSCRIT) return GRUP_NO_ADSCRIT_PSEUDO;
  return refs.grups.get(id) ?? null;
}

export function grupActualDe(refs: FitxaRefs, r: Regidor | undefined): GrupMunicipal | null {
  if (!r) return null;
  return grupDe(refs, r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId);
}

export function nomGrupCurt(g: GrupMunicipal | null | undefined): string {
  return g ? g.sigles || g.nom : "Sense grup";
}

export function colorGrup(g: GrupMunicipal | null | undefined): string {
  return g?.color || COLOR_SENSE_GRUP;
}

// ─── Formats ─────────────────────────────────────────────────────────────────

export function dataCurta(d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!d) return "";
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00:00Z` : d);
  if (Number.isNaN(date.getTime())) return d;
  return date.toLocaleDateString("ca-ES", { ...opts, timeZone: "UTC" });
}

export function etiquetaPle(p: FitxaPleResum | undefined, curta = false): string {
  if (!p) return "Ple desconegut";
  const data = p.dataPle
    ? dataCurta(p.dataPle, curta ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short", year: "numeric" })
    : p.periodeAny && p.periodeMes
    ? `${p.periodeMes}/${p.periodeAny}`
    : "";
  if (curta) return data || "Ple";
  return [data, p.titol].filter(Boolean).join(" · ") || "Ple";
}

/** 5400 → "1 h 30 min"; 95 → "1 min 35 s"; 12 → "12 s" */
export function durada(segons: number): string {
  const s = Math.max(0, Math.round(segons));
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** 3725 → "1:02:05"; 65 → "1:05" */
export function tempsCurt(segons: number): string {
  const s = Math.max(0, Math.floor(segons));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h ? `${h}:` : ""}${h ? String(m).padStart(2, "0") : m}:${String(sec).padStart(2, "0")}`;
}

export function fmtNum(n: number | null | undefined, decimals = 0): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("ca-ES", { maximumFractionDigits: decimals, minimumFractionDigits: 0 });
}

export function fmtPct(n: number | null | undefined, decimals = 0): string {
  return n == null || !Number.isFinite(n) ? "—" : `${fmtNum(n, decimals)} %`;
}

export function plural(n: number, sing: string, plur: string): string {
  return `${fmtNum(n)} ${n === 1 ? sing : plur}`;
}

/** Temps relatiu ("fa 5 min", "fa 2 dies"). */
export function tempsRelatiu(iso: string | null | undefined, ara = Date.now()): string {
  if (!iso) return "";
  const s = Math.round((ara - new Date(iso).getTime()) / 1000);
  if (!Number.isFinite(s)) return "";
  if (s < 45) return "ara mateix";
  if (s < 3600) return `fa ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86_400) return `fa ${Math.round(s / 3600)} h`;
  const d = Math.round(s / 86_400);
  if (d < 30) return `fa ${d} ${d === 1 ? "dia" : "dies"}`;
  return dataCurta(iso);
}

export const etiquetaCls = "text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary";

// ─── Enllaços ────────────────────────────────────────────────────────────────

/** Botó «▶ 1:02:05» que obre el ple en aquell moment del vídeo. */
export function MomentLink({ pleId, inici, className = "", ambPle = false }: { pleId: string; inici?: number | null; className?: string; ambPle?: boolean }) {
  const refs = useFitxaRefs();
  const p = refs.plens.get(pleId);
  const temps = inici != null && Number.isFinite(inici) ? tempsCurt(inici) : null;
  const text = ambPle ? `${etiquetaPle(p, true)}${temps ? ` · ${temps}` : ""}` : temps ?? etiquetaPle(p, true);
  return (
    <Link
      href={hrefMomentPle(refs.basePath, pleId, inici)}
      title={`${etiquetaPle(p)}${temps ? ` · ${temps}` : ""}`}
      aria-label={`Obre el vídeo del ple ${etiquetaPle(p)}${temps ? ` al minut ${temps}` : ""}`}
      className={`inline-flex items-center gap-4 min-h-[32px] sm:min-h-[24px] px-6 rounded-[6px] text-[11px] font-semibold tabular-nums whitespace-nowrap text-brand bg-brand-light/70 hover:bg-brand-light hover:text-brand-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${className}`}
    >
      <Play size={10} className="fill-current shrink-0" aria-hidden />
      {text}
    </Link>
  );
}

/** Cita literal amb el seu moment del vídeo. */
export function CitaMoment({ text, pleId, inici, ambPle = true }: { text?: string | null; pleId: string; inici?: number | null; ambPle?: boolean }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-6">
      {text ? (
        <blockquote className="flex-1 min-w-0 border-l-2 border-border pl-8 text-[12px] italic text-text-secondary leading-relaxed break-words">«{text}»</blockquote>
      ) : (
        <span className="flex-1" />
      )}
      <MomentLink pleId={pleId} inici={inici} ambPle={ambPle} className="self-start shrink-0" />
    </div>
  );
}

/** Avatar + nom d'un regidor amb enllaç a la seva fitxa. */
export function RegidorLink({ id, size = 22, mostraGrup = true }: { id: string | null | undefined; size?: number; mostraGrup?: boolean }) {
  const refs = useFitxaRefs();
  if (!id) return <span className="text-[12px] text-text-tertiary">—</span>;
  const r = refs.regidors.get(id);
  if (!r) {
    return (
      <span className="inline-flex items-center gap-4 text-[12px] font-semibold text-amber-800" title={`Id: ${id}`}>
        <AlertTriangle size={12} aria-hidden /> Regidor/a desconegut/da
      </span>
    );
  }
  const g = grupActualDe(refs, r);
  const propi = id === refs.regidorId;
  const cos = (
    <>
      <AvatarRegidor regidor={r} grup={g} size={size} />
      <span className="text-[12px] font-semibold text-text-primary truncate">{r.nom}</span>
      {mostraGrup && g && <span className="text-[11px] text-text-tertiary whitespace-nowrap">{nomGrupCurt(g)}</span>}
    </>
  );
  if (propi) return <span className="inline-flex items-center gap-6 min-w-0 max-w-full align-middle">{cos}</span>;
  return (
    <Link href={hrefFitxaRegidor(refs.basePath, id)} className="inline-flex items-center gap-6 min-w-0 max-w-full align-middle rounded-small hover:underline decoration-text-tertiary underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
      {cos}
    </Link>
  );
}

/** Xip de grup (color + sigles). */
export function GrupXip({ id, className = "" }: { id: string | null | undefined; className?: string }) {
  const refs = useFitxaRefs();
  const g = grupDe(refs, id);
  return (
    <span className={`inline-flex items-center gap-4 max-w-full text-[11px] font-semibold text-text-secondary ${className}`}>
      <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: colorGrup(g) }} aria-hidden />
      <span className="truncate">{nomGrupCurt(g)}</span>
    </span>
  );
}

// ─── Contenidors ─────────────────────────────────────────────────────────────

export function Bloc({ titol, subtitol, accions, children, className = "", id }: { titol: string; subtitol?: React.ReactNode; accions?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  const hid = useId();
  return (
    <section id={id} aria-labelledby={hid} className={`min-w-0 bg-surface border border-border rounded-card shadow-card px-14 py-12 ${className}`}>
      <div className="flex flex-wrap items-start gap-8 mb-10">
        <div className="min-w-0 flex-1">
          <h3 id={hid} className={etiquetaCls}>
            {titol}
          </h3>
          {subtitol && <p className="mt-3 text-[11px] text-text-tertiary leading-relaxed">{subtitol}</p>}
        </div>
        {accions}
      </div>
      {children}
    </section>
  );
}

export function Buit({ text, accio }: { text: string; accio?: React.ReactNode }) {
  return (
    <div className="py-8">
      <p className="text-[12px] text-text-tertiary leading-relaxed">{text}</p>
      {accio && <div className="mt-6">{accio}</div>}
    </div>
  );
}

/** Origen de la dada: calculada per Clio o valoració de la IA. */
export function Origen({ tipus }: { tipus: "CLIO" | "IA" | "TRANSVERSAL" }) {
  const meta = {
    CLIO: { t: "Calculat per Clio", cls: "bg-slate-100 text-slate-700" },
    IA: { t: "Anàlisi IA dels plens", cls: "bg-indigo-50 text-indigo-700" },
    TRANSVERSAL: { t: "Anàlisi transversal", cls: "bg-violet-50 text-violet-700" },
  }[tipus];
  return <span className={`inline-flex items-center h-[20px] px-6 rounded-pill text-[10px] font-semibold whitespace-nowrap ${meta.cls}`}>{meta.t}</span>;
}

export function Kpi({ label, valor, detall, tone }: { label: string; valor: React.ReactNode; detall?: React.ReactNode; tone?: "bo" | "dolent" | null }) {
  return (
    <div className="min-w-0 bg-surface border border-border rounded-card shadow-card px-12 py-10 flex flex-col gap-3">
      <p className="text-[11px] font-medium text-text-secondary leading-snug">{label}</p>
      <p className={`text-[20px] font-bold tabular-nums leading-tight ${tone === "bo" ? "text-emerald-700" : tone === "dolent" ? "text-red-700" : "text-text-primary"}`}>{valor}</p>
      {detall && <p className="text-[11px] text-text-tertiary leading-snug">{detall}</p>}
    </div>
  );
}

export function ErrorCarrega({ error, onRetry, loading, titol = "No s'han pogut carregar les dades" }: { error: unknown; onRetry: () => void; loading?: boolean; titol?: string }) {
  return (
    <EmptyState
      className="border border-border rounded-card bg-surface"
      icon={<AlertTriangle size={20} className="text-red-500" />}
      title={titol}
      text={error instanceof Error ? error.message : undefined}
      action={
        <ActionButton variant="secondary" size="sm" onClick={onRetry} loading={loading}>
          {!loading && <RotateCcw size={13} aria-hidden />} Torna-ho a provar
        </ActionButton>
      }
    />
  );
}

// ─── Gràfics ─────────────────────────────────────────────────────────────────

/** Barra 0…100 amb valor (role=meter). */
export function Mesura({ label, valor, color = "#0f4c81", detall, delta }: { label: string; valor: number | null; color?: string; detall?: string; delta?: number | null }) {
  const v = valor == null ? null : Math.max(0, Math.min(100, valor));
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-6 text-[12px]">
        <span className="text-text-secondary truncate" title={detall}>{label}</span>
        <span className="flex items-baseline gap-6">
          {delta != null && delta !== 0 && <Delta valor={delta} />}
          <span className="font-semibold tabular-nums text-text-primary">{v == null ? "—" : Math.round(v)}</span>
        </span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v ?? undefined}
        aria-valuetext={v == null ? "Sense dades" : `${Math.round(v)} sobre 100`}
        className="mt-4 h-[6px] rounded-full bg-slate-100 overflow-hidden"
      >
        {v != null && <span className="block h-full rounded-full transition-all motion-reduce:transition-none" style={{ width: `${Math.max(2, v)}%`, backgroundColor: color }} />}
      </div>
    </div>
  );
}

/** Variació (punts) amb fletxa i color neutre. */
export function Delta({ valor, unitat = "" }: { valor: number | null | undefined; unitat?: string }) {
  if (valor == null || !Number.isFinite(valor)) return null;
  const zero = Math.abs(valor) < 0.5;
  return (
    <span
      className={`inline-flex items-center h-[18px] px-5 rounded-pill text-[10px] font-semibold tabular-nums ${zero ? "bg-slate-100 text-text-secondary" : valor > 0 ? "bg-sky-50 text-sky-800" : "bg-amber-50 text-amber-800"}`}
      title="Diferència respecte de l'anàlisi anterior"
    >
      {zero ? "=" : `${valor > 0 ? "▲ +" : "▼ "}${Math.round(valor)}${unitat}`}
      <span className="sr-only"> respecte de l&apos;anàlisi anterior</span>
    </span>
  );
}

/** Barra apilada 100 % amb llegenda accessible. */
export function BarraApilada({ segments, label, alt = 12 }: { segments: Array<{ clau: string; label: string; valor: number; color: string }>; label: string; alt?: number }) {
  const total = segments.reduce((a, s) => a + Math.max(0, s.valor), 0);
  if (!total) return <div className="rounded-full bg-slate-100" style={{ height: alt }} role="img" aria-label={`${label}: sense dades`} />;
  const desc = segments.filter((s) => s.valor > 0).map((s) => `${s.label} ${Math.round((s.valor / total) * 100)} %`).join(", ");
  return (
    <div className="flex w-full gap-[2px] rounded-full overflow-hidden" style={{ height: alt }} role="img" aria-label={`${label}: ${desc}`}>
      {segments
        .filter((s) => s.valor > 0)
        .map((s) => (
          <span key={s.clau} className="h-full" style={{ width: `${(s.valor / total) * 100}%`, backgroundColor: s.color }} title={`${s.label}: ${fmtNum(s.valor)} (${Math.round((s.valor / total) * 100)} %)`} />
        ))}
    </div>
  );
}

export function Llegenda({ items }: { items: Array<{ label: string; color: string; valor?: string }> }) {
  return (
    <ul className="flex flex-wrap gap-x-12 gap-y-4 text-[11px] text-text-secondary">
      {items.map((i) => (
        <li key={i.label} className="inline-flex items-center gap-5">
          <span className="w-[10px] h-[10px] rounded-[3px] shrink-0" style={{ backgroundColor: i.color }} aria-hidden />
          {i.label}
          {i.valor && <span className="font-semibold tabular-nums text-text-primary">{i.valor}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * Columnes per ple (temps de paraula): cada columna enllaça al primer torn del
 * ple. Els plens fora del mandat queden ratllats i atenuats.
 */
export function ColumnesPle({
  punts,
  alt = 72,
  label,
}: {
  punts: Array<{ pleId: string; valor: number; etiqueta: string; inici?: number | null; atenuat?: boolean; color?: string }>;
  alt?: number;
  label: string;
}) {
  const refs = useFitxaRefs();
  const max = Math.max(1, ...punts.map((p) => p.valor));
  if (!punts.length) return null;
  return (
    <div role="group" aria-label={label}>
      <div className="flex items-end gap-[2px] w-full" style={{ height: alt }}>
        {punts.map((p) => {
          const h = p.valor > 0 ? Math.max(3, (p.valor / max) * alt) : 2;
          return (
            <Link
              key={p.pleId}
              href={hrefMomentPle(refs.basePath, p.pleId, p.inici)}
              aria-label={p.etiqueta}
              title={p.etiqueta}
              className="group flex-1 min-w-[3px] h-full flex items-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[2px]"
            >
              <span
                className={`block w-full rounded-t-[2px] transition-opacity group-hover:opacity-80 ${p.atenuat ? "opacity-40" : ""}`}
                style={{
                  height: h,
                  backgroundColor: p.valor > 0 ? p.color ?? "#0f4c81" : "#e2e8f0",
                  backgroundImage: p.atenuat ? "repeating-linear-gradient(135deg, rgba(255,255,255,.55) 0 2px, transparent 2px 5px)" : undefined,
                }}
              />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/** Línies (0…1) per ple, per al to: sentiment (reescalat), confrontació, formalitat. */
export function LiniesTo({
  series,
  n,
  etiquetes,
  label,
  alt = 120,
}: {
  series: Array<{ clau: string; label: string; color: string; valors: Array<number | null> }>;
  n: number;
  etiquetes: string[];
  label: string;
  alt?: number;
}) {
  const W = 600;
  const H = alt;
  if (n < 2) return null;
  const x = (i: number) => 8 + (i / (n - 1)) * (W - 16);
  const y = (v: number) => H - 8 - v * (H - 16);
  const desc = series.map((s) => {
    const vals = s.valors.filter((v): v is number => v != null);
    return vals.length ? `${s.label}: de ${fmtNum(vals[0], 2)} a ${fmtNum(vals[vals.length - 1], 2)}` : `${s.label}: sense dades`;
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full" style={{ height: H }} role="img" aria-label={`${label}. ${desc.join("; ")}`}>
      {[0, 0.5, 1].map((g) => (
        <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="#e8edf3" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray={g === 0.5 ? "4 4" : undefined} />
      ))}
      {series.map((s) => {
        // Trams continus (els plens sense dada tallen la línia)
        const trams: string[][] = [];
        let act: string[] = [];
        s.valors.forEach((v, i) => {
          if (v == null) {
            if (act.length) trams.push(act);
            act = [];
          } else act.push(`${x(i)},${y(Math.max(0, Math.min(1, v)))}`);
        });
        if (act.length) trams.push(act);
        return (
          <g key={s.clau}>
            {trams.map((t, k) =>
              t.length > 1 ? (
                <polyline key={k} points={t.join(" ")} fill="none" stroke={s.color} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
              ) : null
            )}
            {s.valors.map((v, i) =>
              v == null ? null : (
                <circle key={i} cx={x(i)} cy={y(Math.max(0, Math.min(1, v)))} r={3} fill={s.color} vectorEffect="non-scaling-stroke">
                  <title>{`${etiquetes[i] ?? ""} · ${s.label}: ${fmtNum(v, 2)}`}</title>
                </circle>
              )
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Radar (p. ex. Big Five) amb una o dues sèries (actual i anterior). */
export function Radar({
  eixos,
  series,
  label,
  mida = 240,
}: {
  eixos: string[];
  series: Array<{ label: string; color: string; valors: Array<number | null>; discontinua?: boolean }>;
  label: string;
  mida?: number;
}) {
  const c = mida / 2;
  const R = c - 30;
  /** Marge lateral perquè les etiquetes dels eixos no quedin tallades */
  const PAD = 84;
  const n = eixos.length;
  const punt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (i / n) * 2 * Math.PI;
    return [c + Math.cos(a) * R * (v / 100), c + Math.sin(a) * R * (v / 100)] as const;
  };
  const desc = series.map((s) => `${s.label}: ${eixos.map((e, i) => `${e} ${s.valors[i] == null ? "sense dades" : Math.round(s.valors[i]!)}`).join(", ")}`).join(". ");
  return (
    <svg viewBox={`${-PAD} 0 ${mida + PAD * 2} ${mida}`} className="w-full max-w-[400px] mx-auto overflow-visible" role="img" aria-label={`${label}. ${desc}`}>
      {[25, 50, 75, 100].map((g) => (
        <polygon key={g} points={eixos.map((_, i) => punt(i, g).join(",")).join(" ")} fill="none" stroke="#e8edf3" strokeWidth={1} />
      ))}
      {eixos.map((e, i) => {
        const [x, y] = punt(i, 100);
        const [lx, ly] = punt(i, 118);
        return (
          <g key={e}>
            <line x1={c} y1={c} x2={x} y2={y} stroke="#e8edf3" strokeWidth={1} />
            <text x={lx} y={ly} textAnchor={Math.abs(lx - c) < 8 ? "middle" : lx > c ? "start" : "end"} dominantBaseline="middle" className="fill-text-secondary" style={{ fontSize: 11, fontWeight: 600 }}>
              {e}
            </text>
          </g>
        );
      })}
      {series.map((s) => (
        <g key={s.label}>
          <polygon
            points={s.valors.map((v, i) => punt(i, v ?? 0).join(",")).join(" ")}
            fill={s.discontinua ? "none" : s.color}
            fillOpacity={0.15}
            stroke={s.color}
            strokeWidth={s.discontinua ? 1.5 : 2}
            strokeDasharray={s.discontinua ? "4 3" : undefined}
          />
          {!s.discontinua &&
            s.valors.map((v, i) => {
              if (v == null) return null;
              const [x, y] = punt(i, v);
              return (
                <circle key={i} cx={x} cy={y} r={3} fill={s.color}>
                  <title>{`${eixos[i]}: ${Math.round(v)}`}</title>
                </circle>
              );
            })}
        </g>
      ))}
    </svg>
  );
}

/** Eix ideològic −100…100 amb el punt i una banda d'incertesa segons la confiança. */
export function EixIdeologic({ min, max, valor, confianca, anterior }: { min: string; max: string; valor: number | null; confianca: number; anterior?: number | null }) {
  const pos = (v: number) => `${((Math.max(-100, Math.min(100, v)) + 100) / 200) * 100}%`;
  // Banda: amb confiança 100 → ±5; amb 0 → ±50
  const marge = valor == null ? 0 : 5 + (1 - Math.max(0, Math.min(100, confianca)) / 100) * 45;
  return (
    <div className="min-w-0">
      <div className="flex justify-between text-[11px] font-medium text-text-secondary">
        <span>{min}</span>
        <span>{max}</span>
      </div>
      <div
        className="relative mt-6 h-[14px]"
        role="meter"
        aria-label={`${min} – ${max}`}
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={valor ?? undefined}
        aria-valuetext={valor == null ? "Sense prou dades" : `${valor}, confiança ${confianca} %`}
      >
        <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[4px] rounded-full bg-slate-100" aria-hidden />
        <span className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-slate-300" aria-hidden />
        {valor != null && (
          <>
            <span
              className="absolute top-1/2 -translate-y-1/2 h-[10px] rounded-full bg-brand/15"
              style={{ left: pos(valor - marge), right: `calc(100% - ${pos(valor + marge)})` }}
              aria-hidden
            />
            {anterior != null && (
              <span className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[10px] h-[10px] rounded-full border-2 border-dashed border-slate-400 bg-surface" style={{ left: pos(anterior) }} title={`Anterior: ${anterior}`} aria-hidden />
            )}
            <span className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[14px] h-[14px] rounded-full bg-brand ring-2 ring-surface shadow-sm" style={{ left: pos(valor) }} aria-hidden />
          </>
        )}
      </div>
    </div>
  );
}

/** Anell (donut) de quotes amb text central. */
export function Donut({ segments, label, centre, mida = 132 }: { segments: Array<{ clau: string; label: string; valor: number; color: string }>; label: string; centre?: string; mida?: number }) {
  const total = segments.reduce((a, s) => a + Math.max(0, s.valor), 0);
  const r = mida / 2 - 10;
  const C = 2 * Math.PI * r;
  let acc = 0;
  const desc = total ? segments.filter((s) => s.valor > 0).map((s) => `${s.label} ${Math.round((s.valor / total) * 100)} %`).join(", ") : "sense dades";
  return (
    <svg viewBox={`0 0 ${mida} ${mida}`} width={mida} height={mida} role="img" aria-label={`${label}: ${desc}`} className="shrink-0">
      <circle cx={mida / 2} cy={mida / 2} r={r} fill="none" stroke="#f1f5f9" strokeWidth={14} />
      {total > 0 &&
        segments
          .filter((s) => s.valor > 0)
          .map((s) => {
            const frac = s.valor / total;
            const el = (
              <circle
                key={s.clau}
                cx={mida / 2}
                cy={mida / 2}
                r={r}
                fill="none"
                stroke={s.color}
                strokeWidth={14}
                strokeDasharray={`${Math.max(0, frac * C - 1.5)} ${C}`}
                strokeDashoffset={-acc * C}
                transform={`rotate(-90 ${mida / 2} ${mida / 2})`}
              >
                <title>{`${s.label}: ${Math.round(frac * 100)} %`}</title>
              </circle>
            );
            acc += frac;
            return el;
          })}
      {centre && (
        <text x="50%" y="50%" textAnchor="middle" dominantBaseline="central" className="fill-text-primary" style={{ fontSize: 16, fontWeight: 700 }}>
          {centre}
        </text>
      )}
    </svg>
  );
}

/** Paleta neutra per a sèries sense color propi (temes...). */
export const PALETA = ["#0f4c81", "#0e7490", "#7c3aed", "#c2410c", "#15803d", "#be185d", "#a16207", "#334155", "#4d7c0f", "#b91c1c"];
