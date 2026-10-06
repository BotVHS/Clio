/**
 * Rànquings i comparacions entre institucions (SVG/CSS, sense dependències):
 * taula de rànquing (targetes a mòbil), barres comparatives, matriu de calor
 * per indicador i evolució temporal multi-sèrie.
 */

import Link from "next/link";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { formatNum } from "@/components/parlament/ui/viz/format";
import { COLOR_INSTITUCIO, InstitucioLogo } from "./identitat";

export interface EntitatRef {
  key: string;
  nom: string;
  color?: string | null;
  sigla?: string | null;
  logo?: string | null;
  href?: string | null;
  /** Destaca la fila (institució que s'està mirant) */
  actual?: boolean;
}

// ─── Rànquing ─────────────────────────────────────────────────────────────────

export interface RankingFila {
  entitat: EntitatRef;
  valor: number;
  /** Valor formatat («214,6 M€») */
  valorLabel?: string;
  /** Detall sota el nom («311 municipis») */
  detall?: string | null;
  /** Posicions guanyades (+) o perdudes (−) respecte del període anterior */
  canviPosicio?: number | null;
  /** Columnes extra (ja formatades) */
  extres?: Record<string, React.ReactNode>;
}

function Medalla({ pos }: { pos: number }) {
  const cls = pos === 1 ? "bg-amber-100 text-amber-800 ring-amber-300" : pos === 2 ? "bg-slate-100 text-slate-700 ring-slate-300" : pos === 3 ? "bg-orange-50 text-orange-800 ring-orange-200" : "text-text-secondary ring-transparent";
  return <span className={`inline-flex items-center justify-center w-[24px] h-[24px] rounded-full text-[12px] font-bold tabular-nums ring-1 ${cls}`}>{pos}</span>;
}

function CanviPosicio({ v }: { v: number | null | undefined }) {
  if (v === null || v === undefined) return null;
  if (v === 0) return <Minus size={12} className="text-text-tertiary" aria-label="Sense canvis" />;
  const puja = v > 0;
  return (
    <span className={`inline-flex items-center gap-2 text-[10.5px] font-semibold tabular-nums ${puja ? "text-emerald-700" : "text-red-700"}`} title={`${puja ? "Puja" : "Baixa"} ${Math.abs(v)} posicions`}>
      {puja ? <TrendingUp size={11} aria-hidden /> : <TrendingDown size={11} aria-hidden />}
      {Math.abs(v)}
    </span>
  );
}

/**
 * Taula de rànquing: posició (medalles al podi), institució, barra
 * proporcional, valor i columnes extra. A mòbil es dibuixa com a llista.
 */
export function RankingTable({
  files,
  titolValor,
  columnesExtra = [],
  max,
  label,
  className = "",
}: {
  files: RankingFila[];
  titolValor: string;
  columnesExtra?: Array<{ key: string; label: string; align?: "left" | "right" }>;
  /** Referència de la barra (per defecte, el màxim) */
  max?: number;
  label: string;
  className?: string;
}) {
  const top = max ?? Math.max(1, ...files.map((f) => Math.abs(f.valor)));
  const nom = (f: RankingFila) =>
    f.entitat.href ? (
      <Link href={f.entitat.href} className="hover:text-brand transition-colors">
        {f.entitat.nom}
      </Link>
    ) : (
      f.entitat.nom
    );
  return (
    <div className={`rounded-card border border-border bg-surface shadow-card overflow-hidden min-w-0 ${className}`}>
      {/* Escriptori */}
      <table className="hidden md:table w-full text-[13px]" aria-label={label}>
        <thead>
          <tr className="border-b border-border bg-background/60 text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">
            <th scope="col" className="w-[56px] px-14 py-8 text-left font-semibold">#</th>
            <th scope="col" className="px-8 py-8 text-left font-semibold">Institució</th>
            <th scope="col" className="px-8 py-8 text-left font-semibold w-[34%]">{titolValor}</th>
            {columnesExtra.map((c) => (
              <th key={c.key} scope="col" className={`px-12 py-8 font-semibold ${c.align === "left" ? "text-left" : "text-right"}`}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {files.map((f, i) => {
            const c = f.entitat.color || COLOR_INSTITUCIO;
            return (
              <tr key={f.entitat.key} className={f.entitat.actual ? "bg-brand-light/40" : "hover:bg-background/60"} aria-current={f.entitat.actual || undefined}>
                <td className="px-14 py-10">
                  <span className="flex items-center gap-6">
                    <Medalla pos={i + 1} />
                    <CanviPosicio v={f.canviPosicio} />
                  </span>
                </td>
                <td className="px-8 py-10 min-w-0">
                  <span className="flex items-center gap-10 min-w-0">
                    <InstitucioLogo nom={f.entitat.nom} color={c} sigla={f.entitat.sigla} logo={f.entitat.logo} size={28} className="!shadow-none" />
                    <span className="min-w-0">
                      <span className={`block truncate ${f.entitat.actual ? "font-bold" : "font-medium"} text-text-primary`}>{nom(f)}</span>
                      {f.detall && <span className="block text-[11px] text-text-tertiary truncate">{f.detall}</span>}
                    </span>
                  </span>
                </td>
                <td className="px-8 py-10">
                  <span className="flex items-center gap-10">
                    <span className="relative flex-1 h-[8px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                      <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(2, (Math.abs(f.valor) / top) * 100)}%`, background: c }} />
                    </span>
                    <span className="w-[88px] text-right font-semibold text-text-primary tabular-nums whitespace-nowrap">{f.valorLabel ?? formatNum(f.valor)}</span>
                  </span>
                </td>
                {columnesExtra.map((col) => (
                  <td key={col.key} className={`px-12 py-10 tabular-nums text-text-secondary whitespace-nowrap ${col.align === "left" ? "text-left" : "text-right"}`}>
                    {f.extres?.[col.key] ?? "—"}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Mòbil */}
      <ol className="md:hidden divide-y divide-border" aria-label={label}>
        {files.map((f, i) => {
          const c = f.entitat.color || COLOR_INSTITUCIO;
          return (
            <li key={f.entitat.key} className={`px-14 py-12 ${f.entitat.actual ? "bg-brand-light/40" : ""}`}>
              <div className="flex items-center gap-10">
                <Medalla pos={i + 1} />
                <InstitucioLogo nom={f.entitat.nom} color={c} sigla={f.entitat.sigla} logo={f.entitat.logo} size={28} className="!shadow-none" />
                <span className="flex-1 min-w-0">
                  <span className={`block text-[13px] truncate ${f.entitat.actual ? "font-bold" : "font-medium"} text-text-primary`}>{nom(f)}</span>
                  {f.detall && <span className="block text-[11px] text-text-tertiary truncate">{f.detall}</span>}
                </span>
                <span className="text-right shrink-0">
                  <span className="block text-[13px] font-semibold text-text-primary tabular-nums">{f.valorLabel ?? formatNum(f.valor)}</span>
                  <CanviPosicio v={f.canviPosicio} />
                </span>
              </div>
              <span className="block mt-8 ml-[34px] h-[6px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (Math.abs(f.valor) / top) * 100)}%`, background: c }} />
              </span>
              {columnesExtra.length > 0 && (
                <dl className="mt-8 ml-[34px] flex flex-wrap gap-x-14 gap-y-4 text-[11px]">
                  {columnesExtra.map((col) => (
                    <div key={col.key} className="flex gap-4">
                      <dt className="text-text-tertiary">{col.label}</dt>
                      <dd className="font-medium text-text-secondary tabular-nums">{f.extres?.[col.key] ?? "—"}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ─── Barres comparatives ──────────────────────────────────────────────────────

/**
 * Comparació d'un indicador entre institucions (barres horitzontals amb el
 * color de cada institució) i línia de mitjana opcional.
 */
export function ComparisonBars({
  data,
  label,
  mitjana,
  format = formatNum,
  className = "",
}: {
  data: Array<{ entitat: EntitatRef; valor: number }>;
  label: string;
  /** Mostra una línia vertical amb la mitjana del conjunt */
  mitjana?: boolean;
  format?: (n: number) => string;
  className?: string;
}) {
  const top = Math.max(1, ...data.map((d) => d.valor));
  const avg = data.length ? data.reduce((s, d) => s + d.valor, 0) / data.length : 0;
  return (
    <figure className={`min-w-0 ${className}`}>
      <ul aria-label={label} className="space-y-10">
        {data.map((d) => {
          const c = d.entitat.color || COLOR_INSTITUCIO;
          return (
            <li key={d.entitat.key} className="grid grid-cols-[minmax(84px,150px)_1fr_auto] items-center gap-x-10">
              <span className={`flex items-center gap-6 min-w-0 text-[12px] ${d.entitat.actual ? "font-bold" : "font-medium"} text-text-primary`}>
                <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ background: c }} aria-hidden />
                <span className="truncate" title={d.entitat.nom}>{d.entitat.sigla ?? d.entitat.nom}</span>
              </span>
              <span className="relative h-[14px] rounded-[4px] bg-slate-100" aria-hidden>
                <span className="absolute inset-y-0 left-0 rounded-[4px] transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${Math.max(1, (d.valor / top) * 100)}%`, background: c, opacity: d.entitat.actual === false ? 0.55 : 1 }} />
                {mitjana && <span className="absolute -inset-y-[3px] w-[2px] rounded-full bg-text-primary/70" style={{ left: `calc(${(avg / top) * 100}% - 1px)` }} />}
              </span>
              <span className="text-[12px] font-semibold text-text-primary tabular-nums text-right whitespace-nowrap">{format(d.valor)}</span>
            </li>
          );
        })}
      </ul>
      {mitjana && data.length > 1 && (
        <figcaption className="flex items-center gap-6 mt-10 text-[11px] text-text-secondary">
          <span className="w-[2px] h-[12px] rounded-full bg-text-primary/70" aria-hidden />
          Mitjana: <span className="font-semibold text-text-primary tabular-nums">{format(avg)}</span>
        </figcaption>
      )}
    </figure>
  );
}

// ─── Matriu de comparació ─────────────────────────────────────────────────────

export interface IndicadorComparat {
  key: string;
  label: string;
  /** Valor per entitat (key de l'entitat → número) */
  valors: Record<string, number | null>;
  format?: (n: number) => string;
  /** true: el valor més baix és el millor (es pinta en verd) */
  menysEsMillor?: boolean;
  unitat?: string;
}

/**
 * Matriu indicadors × institucions amb cel·les de calor: el millor valor de
 * cada fila en verd, el pitjor en vermell (to suau). A mòbil, desplaçament
 * horitzontal amb la primera columna fixa.
 */
export function ComparisonMatrix({ entitats, indicadors, label, className = "" }: { entitats: EntitatRef[]; indicadors: IndicadorComparat[]; label: string; className?: string }) {
  return (
    <div className={`relative rounded-card border border-border bg-surface shadow-card overflow-x-auto min-w-0 ${className}`}>
      <table className="w-full text-[12.5px] border-separate border-spacing-0" aria-label={label}>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-[1] bg-background text-left px-14 py-10 text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary border-b border-border min-w-[150px]">
              Indicador
            </th>
            {entitats.map((e) => (
              <th key={e.key} scope="col" className={`px-12 py-10 text-right border-b border-border min-w-[104px] ${e.actual ? "bg-brand-light/60" : "bg-background"}`}>
                <span className="inline-flex items-center gap-6 justify-end">
                  <InstitucioLogo nom={e.nom} color={e.color} sigla={e.sigla} logo={e.logo} size={20} className="!shadow-none" />
                  <span className="text-[12px] font-semibold text-text-primary whitespace-nowrap" title={e.nom}>{e.sigla ?? e.nom}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {indicadors.map((ind) => {
            const vals = entitats.map((e) => ind.valors[e.key]).filter((v): v is number => v !== null && v !== undefined);
            const mn = Math.min(...vals);
            const mx = Math.max(...vals);
            const f = ind.format ?? formatNum;
            return (
              <tr key={ind.key}>
                <th scope="row" className="sticky left-0 z-[1] bg-surface text-left px-14 py-10 font-medium text-text-primary border-b border-border">
                  {ind.label}
                  {ind.unitat && <span className="block text-[10.5px] font-normal text-text-tertiary">{ind.unitat}</span>}
                </th>
                {entitats.map((e) => {
                  const v = ind.valors[e.key];
                  const millor = v !== null && v !== undefined && vals.length > 1 && v === (ind.menysEsMillor ? mn : mx);
                  const pitjor = v !== null && v !== undefined && vals.length > 1 && v === (ind.menysEsMillor ? mx : mn) && mn !== mx;
                  return (
                    <td
                      key={e.key}
                      className={`px-12 py-10 text-right tabular-nums border-b border-border whitespace-nowrap ${
                        millor ? "bg-emerald-50 text-emerald-800 font-semibold" : pitjor ? "bg-red-50/70 text-red-700" : e.actual ? "bg-brand-light/30 text-text-primary" : "text-text-primary"
                      }`}
                    >
                      {v === null || v === undefined ? <span className="text-text-tertiary">—</span> : f(v)}
                      {millor && <span className="sr-only"> (millor)</span>}
                      {pitjor && <span className="sr-only"> (pitjor)</span>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Evolució temporal ────────────────────────────────────────────────────────

/**
 * Evolució d'un indicador per a diverses institucions (línies SVG amb eix X
 * d'anys i 3 línies de guia). Responsiu: el SVG s'escala a l'amplada.
 */
export function TrendComparison({
  series,
  anys,
  label,
  format = formatNum,
  height = 200,
  className = "",
}: {
  series: Array<{ entitat: EntitatRef; valors: Array<number | null> }>;
  anys: Array<string | number>;
  label: string;
  format?: (n: number) => string;
  height?: number;
  className?: string;
}) {
  const W = 600;
  const H = height;
  const padL = 8;
  const padR = 8;
  const padT = 12;
  const padB = 24;
  const all = series.flatMap((s) => s.valors.filter((v): v is number => v !== null));
  const max = Math.max(1, ...all) * 1.08;
  const x = (i: number) => padL + (anys.length <= 1 ? (W - padL - padR) / 2 : (i / (anys.length - 1)) * (W - padL - padR));
  const y = (v: number) => padT + (1 - v / max) * (H - padT - padB);
  const guies = [0.25, 0.5, 0.75, 1].map((r) => max * r / 1.08);
  return (
    <figure className={`min-w-0 ${className}`}>
      <div className="relative">
        <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full block min-w-0" style={{ height: H }} role="img" aria-label={label}>
          {guies.map((g) => (
            <line key={g} x1={padL} x2={W - padR} y1={y(g)} y2={y(g)} stroke="#e8edf3" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
          ))}
          <line x1={padL} x2={W - padR} y1={H - padB} y2={H - padB} stroke="#d5dde7" vectorEffect="non-scaling-stroke" />
          {series.map((s) => {
            const c = s.entitat.color || COLOR_INSTITUCIO;
            const pts = s.valors.map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean);
            return (
              <polyline
                key={s.entitat.key}
                points={pts.join(" ")}
                fill="none"
                stroke={c}
                strokeWidth={s.entitat.actual ? 2.75 : 1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={s.entitat.actual === false ? 0.6 : 1}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
        {/* Etiquetes d'eix en HTML perquè no es deformin amb l'escala */}
        <div className="absolute inset-x-0 bottom-0 h-[20px] flex justify-between px-[1%] text-[10.5px] text-text-tertiary tabular-nums pointer-events-none" aria-hidden>
          {anys.map((a, i) => (
            <span key={String(a)} className={i === 0 || i === anys.length - 1 || anys.length <= 8 ? "" : "hidden sm:inline"}>
              {a}
            </span>
          ))}
        </div>
        <div className="absolute left-0 top-0 text-[10px] text-text-tertiary tabular-nums pointer-events-none" aria-hidden>
          {format(guies[3])}
        </div>
      </div>
      <figcaption className="flex flex-wrap gap-x-14 gap-y-4 mt-10">
        {series.map((s) => {
          const darrer = [...s.valors].reverse().find((v) => v !== null);
          return (
            <span key={s.entitat.key} className={`inline-flex items-center gap-5 text-[11px] ${s.entitat.actual ? "font-bold text-text-primary" : "text-text-secondary"}`}>
              <span className="w-[10px] h-[3px] rounded-full" style={{ background: s.entitat.color || COLOR_INSTITUCIO }} aria-hidden />
              {s.entitat.sigla ?? s.entitat.nom}
              {darrer != null && <span className="tabular-nums font-semibold text-text-primary">{format(darrer)}</span>}
            </span>
          );
        })}
      </figcaption>
    </figure>
  );
}
