"use client";

/**
 * Radar d'iniciatives: capçalera de KPI, barra de filtres desats, barra de
 * repartiment per tipologia i llista densa (taula a escriptori, targetes a
 * mòbil) amb icona de tipologia, grups proponents, estat, termini i
 * activitat recent.
 */

import Link from "next/link";
import { useMemo } from "react";
import { BookmarkPlus, CalendarClock, Eye, FilePlus, Inbox, Reply, Star, Timer } from "lucide-react";
import { StatGrid, StatTile } from "../stats";
import { CardList, CardListItem, DataTable, SortTh, THead, Td, Th, Tr, useSort, type SortState } from "../table";
import { SkeletonRows } from "../states";
import { ErrorState } from "../states";
import { EstatIniciativaBadge, DeadlineChip, GrupsInline, TempsRelatiu, TipologiaIcon, TramPill } from "./primitives";
import { Sparkline } from "./charts";
import { VizEmptyState } from "./illustrations";
import { TIPOLOGIES, TIPOLOGIES_ORDRE, tipologia, type GrupRef, type TipologiaKey } from "./tokens";
import { formatData, formatNum, toDate } from "./format";

export interface IniciativaView {
  id: string;
  numExpedient: string;
  /** Codi de tipologia, prefix o clau («250», «PR») — per defecte, el prefix del número */
  tipologia?: string | null;
  titol: string;
  /** Data d'obertura (ISO) */
  dataObertura: string | null;
  proponents: GrupRef[];
  /** Text lliure dels proponents («Ester Capella i Farré (GP ERC)») */
  proponentsText?: string | null;
  estat: string;
  comissio?: string | null;
  /** Tràmits per setmana (les darreres n setmanes, la darrera és l'actual) */
  activitat?: number[];
  ultimTramit?: { descripcio: string; data: string } | null;
  termini?: { fi: string; label?: string; complert?: boolean } | null;
  seguida?: boolean;
  /** Del grup propi */
  propia?: boolean;
  href?: string | null;
  /** Extracte del cos (la primera pregunta, el primer acord…) */
  extracte?: string | null;
  /** El Govern ja hi ha respost */
  resposta?: boolean;
}

/** Extracte del cos sota el títol (cita curta, 2 línies). */
function Extracte({ r }: { r: IniciativaView }) {
  if (!r.extracte && !r.resposta) return null;
  return (
    <>
      {r.extracte && (
        <p className="mt-4 pl-8 border-l-2 border-slate-200 text-[12px] leading-snug text-text-secondary line-clamp-2" title={r.extracte}>
          {r.extracte}
        </p>
      )}
      {r.resposta && (
        <p className="mt-4 inline-flex items-center gap-4 text-[11px] font-semibold text-emerald-700">
          <Reply size={11} aria-hidden /> Amb resposta del Govern
        </p>
      )}
    </>
  );
}

/** Botó de vista prèvia del contingut (no obre la fitxa). */
function BotoPrevia({ r, onPreview, className = "" }: { r: IniciativaView; onPreview: (r: IniciativaView) => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onPreview(r);
      }}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label={`Llegeix el contingut de ${r.numExpedient}`}
      title="Llegeix el contingut"
      className={`inline-flex items-center justify-center gap-4 h-[32px] min-w-[32px] px-6 rounded-small text-[11.5px] font-semibold text-text-secondary hover:text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${className}`}
    >
      <Eye size={14} aria-hidden />
    </button>
  );
}

// ─── KPI ──────────────────────────────────────────────────────────────────────

/** Capçalera de KPI del radar. Els valors `null` mostren skeleton. */
export function RadarKpis({
  noves,
  novesSerie,
  pendentsResposta,
  pendentsFora,
  terminisPropers,
  terminisUrgents,
  propies,
  propiesSerie,
  colorPropi = "#0f4c81",
  hrefs = {},
}: {
  noves: number | null;
  /** Noves per setmana (sparkline) */
  novesSerie?: number[];
  pendentsResposta: number | null;
  /** D'aquestes, fora de termini */
  pendentsFora?: number;
  terminisPropers: number | null;
  /** D'aquests, en ≤ 2 dies hàbils */
  terminisUrgents?: number;
  propies?: number | null;
  propiesSerie?: number[];
  colorPropi?: string;
  hrefs?: Partial<Record<"noves" | "pendents" | "terminis" | "propies", string>>;
}) {
  return (
    <StatGrid cols={4}>
      <StatTile label="Noves de la setmana" icon={<FilePlus size={14} />} value={noves === null ? null : formatNum(noves)} href={hrefs.noves}
        detail={novesSerie && novesSerie.length > 1 ? `${novesSerie[novesSerie.length - 2] ?? 0} la setmana passada` : undefined}>
        {novesSerie && <Sparkline values={novesSerie} width={120} height={24} variant="bars" label={`Iniciatives noves per setmana: ${novesSerie.join(", ")}`} />}
      </StatTile>
      <StatTile
        label="Pendents del Govern"
        icon={<Inbox size={14} />}
        value={pendentsResposta === null ? null : formatNum(pendentsResposta)}
        tone={pendentsFora ? "warning" : "default"}
        href={hrefs.pendents}
        detail={pendentsFora ? `${formatNum(pendentsFora)} fora de termini` : "Totes dins de termini"}
      />
      <StatTile
        label="Terminis propers"
        icon={<Timer size={14} />}
        value={terminisPropers === null ? null : formatNum(terminisPropers)}
        unit="10 dies"
        tone={terminisUrgents ? "danger" : "default"}
        href={hrefs.terminis}
        detail={terminisUrgents ? `${formatNum(terminisUrgents)} vencen en ≤ 2 dies hàbils` : "Cap d'urgent"}
      />
      {propies !== undefined && (
        <StatTile label="Del nostre grup" icon={<Star size={14} />} value={propies === null ? null : formatNum(propies)} accent={colorPropi} href={hrefs.propies} unit="en tràmit">
          {propiesSerie && <Sparkline values={propiesSerie} width={120} height={24} color={colorPropi} label={`Iniciatives pròpies per setmana: ${propiesSerie.join(", ")}`} />}
        </StatTile>
      )}
    </StatGrid>
  );
}

// ─── Filtres desats ───────────────────────────────────────────────────────────

export interface FiltreDesat {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  /** Color del punt (p. ex. un grup) */
  color?: string;
}

/**
 * Barra de filtres desats (vistes): píndoles amb recompte, la seleccionada
 * en sòlid; a mòbil fa scroll horitzontal. `onSave` afegeix «Desa la vista».
 */
export function SavedFiltersBar({
  filtres,
  actiu,
  onSelect,
  onSave,
  className = "",
}: {
  filtres: FiltreDesat[];
  actiu: string;
  onSelect: (id: string) => void;
  onSave?: () => void;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-6 overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0 ${className}`} role="group" aria-label="Vistes desades">
      {filtres.map((f) => {
        const on = f.id === actiu;
        return (
          <button
            key={f.id}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(f.id)}
            className={`shrink-0 inline-flex items-center gap-6 h-[32px] px-12 rounded-pill border text-[12px] font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none ${
              on ? "bg-text-primary border-text-primary text-white" : "bg-surface border-border text-text-secondary hover:text-text-primary hover:border-slate-300"
            }`}
          >
            {f.color && <span className="w-[7px] h-[7px] rounded-full" style={{ background: f.color }} aria-hidden />}
            {f.icon}
            {f.label}
            {f.count !== undefined && (
              <span className={`min-w-[18px] h-[18px] px-5 rounded-pill text-[10.5px] tabular-nums inline-flex items-center justify-center ${on ? "bg-white/20 text-white" : "bg-slate-100 text-text-secondary"}`}>
                {formatNum(f.count)}
              </span>
            )}
          </button>
        );
      })}
      {onSave && (
        <button
          type="button"
          onClick={onSave}
          className="shrink-0 inline-flex items-center gap-5 h-[32px] px-10 rounded-pill border border-dashed border-slate-300 text-[12px] font-medium text-text-secondary hover:text-brand hover:border-brand/40 transition-colors"
        >
          <BookmarkPlus size={13} aria-hidden /> Desa la vista
        </button>
      )}
    </div>
  );
}

// ─── Repartiment per tipologia ────────────────────────────────────────────────

/**
 * Barra de repartiment per tipologia amb llegenda clicable (filtre). Mostra
 * la mescla de l'activitat d'un cop d'ull.
 */
export function TipologiaMix({
  counts,
  actiu,
  onToggle,
  className = "",
}: {
  counts: Partial<Record<TipologiaKey, number>>;
  actiu?: TipologiaKey | null;
  onToggle?: (k: TipologiaKey | null) => void;
  className?: string;
}) {
  const items = TIPOLOGIES_ORDRE.map((k) => ({ k, v: counts[k] ?? 0 })).filter((x) => x.v > 0);
  const total = items.reduce((s, x) => s + x.v, 0) || 1;
  return (
    <div className={className}>
      <div className="flex h-[8px] w-full overflow-hidden rounded-full gap-[2px]" role="img" aria-label={`Repartiment per tipologia: ${items.map((x) => `${TIPOLOGIES[x.k].plural} ${x.v}`).join(", ")}`}>
        {items.map((x) => (
          <span
            key={x.k}
            className={`h-full transition-opacity motion-reduce:transition-none ${actiu && actiu !== x.k ? "opacity-25" : ""}`}
            style={{ width: `${(x.v / total) * 100}%`, background: TIPOLOGIES[x.k].color }}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-4 mt-8">
        {items.map((x) => {
          const t = TIPOLOGIES[x.k];
          const on = actiu === x.k;
          const Icon = t.icon;
          const body = (
            <>
              <Icon size={12} aria-hidden style={{ color: t.color }} />
              <span>{t.plural}</span>
              <span className="tabular-nums font-semibold text-text-primary">{formatNum(x.v)}</span>
            </>
          );
          return onToggle ? (
            <button
              key={x.k}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(on ? null : x.k)}
              className={`inline-flex items-center gap-5 h-[28px] px-8 rounded-small text-[11.5px] transition-colors ${on ? "bg-surface border border-border shadow-card text-text-primary" : "text-text-secondary hover:bg-slate-100 border border-transparent"}`}
            >
              {body}
            </button>
          ) : (
            <span key={x.k} className="inline-flex items-center gap-5 h-[24px] px-6 text-[11.5px] text-text-secondary">
              {body}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ─── Llista ───────────────────────────────────────────────────────────────────

type SortKey = "titol" | "data" | "estat" | "termini";

/** Comptadors per tipologia d'una llista d'iniciatives. */
export function comptaTipologies(rows: Pick<IniciativaView, "tipologia" | "numExpedient">[]): Partial<Record<TipologiaKey, number>> {
  const out: Partial<Record<TipologiaKey, number>> = {};
  for (const r of rows) {
    const k = tipologia(r.tipologia ?? r.numExpedient).key;
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/**
 * Llista densa d'iniciatives. Taula ordenable a partir de `md`, targetes a
 * mòbil. Estats de càrrega, error i buit inclosos.
 */
export function IniciativesRadar({
  rows,
  loading,
  error,
  onRetry,
  onOpen,
  onToggleSeguida,
  onPreview,
  empty,
  ara,
  festius,
  initialSort = { key: "data", dir: "desc" },
  sortable = true,
  hrefFor,
  busy,
  label = "Iniciatives",
  className = "",
}: {
  rows: IniciativaView[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onOpen?: (r: IniciativaView) => void;
  onToggleSeguida?: (r: IniciativaView) => void;
  /** Vista prèvia del contingut (què es pregunta / proposa) sense sortir del llistat */
  onPreview?: (r: IniciativaView) => void;
  /** Contingut de l'estat buit (per defecte, un missatge genèric) */
  empty?: React.ReactNode;
  ara?: Date;
  festius?: string[];
  initialSort?: SortState<SortKey>;
  /** false: l'ordre ve del servidor (capçaleres no ordenables) */
  sortable?: boolean;
  /** Enllaç de la fitxa (el títol es renderitza com a <Link>) */
  hrefFor?: (r: IniciativaView) => string;
  /** Recarregant (es manté el contingut amb aria-busy) */
  busy?: boolean;
  label?: string;
  className?: string;
}) {
  const accessors = useMemo(
    () => ({
      titol: (r: IniciativaView) => r.titol,
      data: (r: IniciativaView) => (r.dataObertura ? toDate(r.dataObertura).getTime() : null),
      estat: (r: IniciativaView) => r.estat,
      termini: (r: IniciativaView) => (r.termini && !r.termini.complert ? toDate(r.termini.fi).getTime() : null),
    }),
    []
  );
  const { sorted: ordenades, sort, toggle } = useSort<IniciativaView, SortKey>(rows, accessors, initialSort);
  const sorted = sortable ? ordenades : rows;
  // Columnes opcionals: només si alguna fila en té dades
  const ambTermini = rows.some((r) => r.termini);
  const ambActivitat = rows.some((r) => r.activitat && r.activitat.length > 0);
  const cap = (l: string, k: SortKey, c?: string, align?: "left" | "right") =>
    sortable ? <SortTh label={l} sortKey={k} sort={sort} onSort={toggle} className={c} align={align} /> : <Th className={c} align={align}>{l}</Th>;

  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (loading) return <SkeletonRows rows={6} className={className} />;
  if (rows.length === 0)
    return <>{empty ?? <VizEmptyState cas="iniciatives" title="Cap iniciativa amb aquests filtres" text="Prova d'ampliar el període o de treure algun filtre." />}</>;

  return (
    <div className={`${busy ? "opacity-70 transition-opacity" : ""} ${className}`} aria-busy={busy || undefined}>
      {/* Escriptori */}
      <DataTable label={label} className="hidden md:block">
        <THead>
          <tr>
            <Th className="w-[44px]"><span className="sr-only">Tipologia</span></Th>
            {cap("Iniciativa", "titol")}
            <Th className="w-[170px]">Proponents</Th>
            {cap("Estat", "estat", "w-[200px]")}
            {ambTermini && cap("Termini", "termini", "w-[150px]")}
            {ambActivitat && <Th className="w-[84px] hidden lg:table-cell">Activitat</Th>}
            {cap("Obertura", "data", "w-[96px]", "right")}
          </tr>
        </THead>
        <tbody>
          {sorted.map((r) => {
            const t = tipologia(r.tipologia ?? r.numExpedient);
            return (
              <Tr key={r.id} onActivate={onOpen ? () => onOpen(r) : undefined} label={onOpen ? `${t.label}: ${r.titol}` : undefined} className={r.propia ? "shadow-[inset_3px_0_0_#f59e0b]" : ""}>
                <Td className="!pr-0">
                  <TipologiaIcon valor={r.tipologia ?? r.numExpedient} />
                </Td>
                <Td>
                  <div className="min-w-0 max-w-[620px]">
                    <p className="text-[13px] font-medium text-text-primary leading-snug line-clamp-2" title={r.titol}>
                      {hrefFor ? (
                        <Link href={hrefFor(r)} onClick={(e) => e.stopPropagation()} className="hover:text-brand hover:underline underline-offset-2 decoration-brand/30">
                          {r.titol}
                        </Link>
                      ) : (
                        r.titol
                      )}
                    </p>
                    <p className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-4 text-[11px] text-text-secondary">
                      <span className="font-semibold" style={{ color: t.color }}>{t.sigla}</span>
                      <TramPill num={r.numExpedient} />
                      {r.comissio && <span className="truncate">· {r.comissio}</span>}
                      {r.seguida && (
                        <span className="inline-flex items-center gap-3 text-amber-700">
                          <Star size={10} className="fill-amber-400 text-amber-500" aria-hidden /> Seguida
                        </span>
                      )}
                    </p>
                    <Extracte r={r} />
                  </div>
                </Td>
                <Td>
                  {r.proponents.length === 0 && r.proponentsText ? (
                    <span className="text-[12px] text-text-secondary line-clamp-2" title={r.proponentsText}>{r.proponentsText}</span>
                  ) : (
                    <GrupsInline grups={r.proponents} max={2} />
                  )}
                </Td>
                <Td>
                  <EstatIniciativaBadge estat={r.estat} size="xs" />
                  {r.ultimTramit && (
                    <p className="text-[11px] text-text-secondary mt-4 line-clamp-1" title={`${r.ultimTramit.descripcio} · ${formatData(r.ultimTramit.data)}`}>
                      {r.ultimTramit.descripcio}
                    </p>
                  )}
                </Td>
                {ambTermini && (
                  <Td>
                    {r.termini ? <DeadlineChip fi={r.termini.fi} ara={ara} festius={festius} complert={r.termini.complert} size="xs" /> : <span className="text-text-tertiary text-[12px]">—</span>}
                    {r.termini?.label && <p className="text-[10.5px] text-text-tertiary mt-3">{r.termini.label}</p>}
                  </Td>
                )}
                {ambActivitat && (
                  <Td className="hidden lg:table-cell">
                    {r.activitat && r.activitat.length > 0 ? (
                      <Sparkline values={r.activitat} width={64} height={20} variant="bars" color={t.color} label={`Tràmits per setmana: ${r.activitat.join(", ")}`} />
                    ) : (
                      <span className="text-text-tertiary text-[12px]">—</span>
                    )}
                  </Td>
                )}
                <Td align="right">
                  <span className="text-[12px] text-text-secondary whitespace-nowrap">
                    {r.dataObertura ? <TempsRelatiu data={r.dataObertura} ara={ara} /> : "—"}
                  </span>
                  {onPreview && <BotoPrevia r={r} onPreview={onPreview} className="ml-4 align-middle" />}
                  {onToggleSeguida && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleSeguida(r);
                      }}
                      aria-pressed={!!r.seguida}
                      aria-label={r.seguida ? "Deixa de seguir" : "Segueix la iniciativa"}
                      className={`ml-6 inline-flex items-center justify-center w-[28px] h-[28px] rounded-small align-middle transition-opacity hover:bg-slate-100 ${r.seguida ? "text-amber-500" : "text-text-tertiary opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"}`}
                    >
                      <Star size={14} className={r.seguida ? "fill-amber-400" : ""} aria-hidden />
                    </button>
                  )}
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </DataTable>

      {/* Mòbil */}
      <CardList label={label} className="md:hidden">
        {sorted.map((r) =>
          onPreview ? (
            // Amb vista prèvia: dos botons germans (mai un botó dins d'un altre)
            <li key={r.id} className="relative">
              <button
                type="button"
                onClick={onOpen ? () => onOpen(r) : undefined}
                className="w-full text-left px-14 pt-12 pb-[44px] hover:bg-slate-50 active:bg-slate-100 focus-visible:outline-none focus-visible:bg-brand-light/50 transition-colors"
              >
                <IniciativaCardBody r={r} ara={ara} festius={festius} />
              </button>
              <button
                type="button"
                onClick={() => onPreview(r)}
                className="absolute right-8 bottom-6 inline-flex items-center gap-4 min-h-[32px] px-8 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <Eye size={13} aria-hidden /> Llegeix el contingut
              </button>
            </li>
          ) : (
            <CardListItem key={r.id} onActivate={onOpen ? () => onOpen(r) : undefined} label={onOpen ? r.titol : undefined}>
              <IniciativaCardBody r={r} ara={ara} festius={festius} />
            </CardListItem>
          ),
        )}
      </CardList>
    </div>
  );
}

/** Contingut d'una iniciativa en format targeta (mòbil i llistes laterals). */
export function IniciativaCardBody({ r, ara, festius, compact }: { r: IniciativaView; ara?: Date; festius?: string[]; compact?: boolean }) {
  const t = tipologia(r.tipologia ?? r.numExpedient);
  return (
    <div className={`flex gap-10 ${r.propia ? "relative before:absolute before:-left-14 before:top-0 before:bottom-0 before:w-[3px] before:bg-amber-400 before:rounded-r" : ""}`}>
      <TipologiaIcon valor={r.tipologia ?? r.numExpedient} size={compact ? 24 : 28} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-text-primary leading-snug line-clamp-3">{r.titol}</p>
        <p className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-4 text-[11px] text-text-secondary">
          <span className="font-semibold" style={{ color: t.color }}>{t.sigla}</span>
          <span className="font-mono tabular-nums">{r.numExpedient}</span>
          {r.dataObertura && <span>· <TempsRelatiu data={r.dataObertura} ara={ara} /></span>}
        </p>
        {!compact && <Extracte r={r} />}
        <div className="flex flex-wrap items-center gap-4 mt-8">
          <EstatIniciativaBadge estat={r.estat} size="xs" />
          {r.termini && <DeadlineChip fi={r.termini.fi} ara={ara} festius={festius} complert={r.termini.complert} size="xs" />}
          {!compact && <GrupsInline grups={r.proponents} max={2} />}
        </div>
      </div>
    </div>
  );
}

/** Llista compacta d'iniciatives (comissions, laterals). */
export function IniciativesCompactList({ rows, onOpen, ara, max = 5, empty }: { rows: IniciativaView[]; onOpen?: (r: IniciativaView) => void; ara?: Date; max?: number; empty?: string }) {
  if (rows.length === 0) return <VizEmptyState cas="iniciatives" compact bordered={false} title={empty ?? "Cap iniciativa en tràmit"} />;
  return (
    <ul className="divide-y divide-border -my-4">
      {rows.slice(0, max).map((r) => (
        <li key={r.id}>
          {onOpen ? (
            <button type="button" onClick={() => onOpen(r)} className="w-full text-left py-10 hover:bg-slate-50 -mx-8 px-8 rounded-small transition-colors focus-visible:outline-none focus-visible:bg-brand-light/50">
              <IniciativaCardBody r={r} ara={ara} compact />
            </button>
          ) : (
            <div className="py-10">
              <IniciativaCardBody r={r} ara={ara} compact />
            </div>
          )}
        </li>
      ))}
      {rows.length > max && (
        <li className="pt-8 text-[11.5px] text-text-secondary flex items-center gap-4">
          <CalendarClock size={12} aria-hidden className="text-text-tertiary" /> I {rows.length - max} més
        </li>
      )}
    </ul>
  );
}
