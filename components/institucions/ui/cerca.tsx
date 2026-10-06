"use client";

/**
 * Cerca universal: resultats amb tipus (icona + color), ressaltat de termes,
 * institució i metadades; facetes amb recomptes (columna a escriptori,
 * desplegable a mòbil) i xips de filtres actius.
 */

import { Fragment, useState } from "react";
import {
  ArrowUpRight, BadgeEuro, CalendarDays, ChevronDown, FileText, Gavel, HandCoins, Handshake, ScrollText, ShieldAlert, SlidersHorizontal, Users, Wallet, X, type LucideIcon,
} from "lucide-react";
import { formatData } from "@/components/parlament/ui/viz/format";
import { InstitucioLogo } from "./identitat";

// ─── Tipus de resultat ────────────────────────────────────────────────────────

export const TIPUS_RESULTAT: Record<string, { label: string; plural: string; icon: LucideIcon; cls: string }> = {
  contracte: { label: "Contracte", plural: "Contractes", icon: Gavel, cls: "bg-rose-50 text-rose-700" },
  licitacio: { label: "Licitació", plural: "Licitacions", icon: Gavel, cls: "bg-rose-50 text-rose-700" },
  acta: { label: "Acta", plural: "Actes", icon: ScrollText, cls: "bg-brand-light text-brand" },
  carrec: { label: "Càrrec", plural: "Càrrecs", icon: Users, cls: "bg-sky-50 text-sky-800" },
  subvencio: { label: "Subvenció", plural: "Subvencions", icon: HandCoins, cls: "bg-emerald-50 text-emerald-800" },
  conveni: { label: "Conveni", plural: "Convenis", icon: Handshake, cls: "bg-violet-50 text-violet-700" },
  retribucio: { label: "Retribució", plural: "Retribucions", icon: BadgeEuro, cls: "bg-amber-50 text-amber-800" },
  pressupost: { label: "Pressupost", plural: "Pressupostos", icon: Wallet, cls: "bg-slate-100 text-slate-700" },
  agenda: { label: "Agenda", plural: "Agenda", icon: CalendarDays, cls: "bg-cyan-50 text-cyan-800" },
  alerta: { label: "Alerta", plural: "Alertes", icon: ShieldAlert, cls: "bg-red-50 text-red-700" },
  document: { label: "Document", plural: "Documents", icon: FileText, cls: "bg-slate-100 text-slate-700" },
};

export function tipusResultat(v: string | null | undefined) {
  return TIPUS_RESULTAT[(v ?? "").toLowerCase()] ?? TIPUS_RESULTAT.document;
}

// ─── Ressaltat ────────────────────────────────────────────────────────────────

function plega(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Ressalta coincidències sense HTML injectat: accepta fragments amb
 * `<mark>…</mark>` (Meilisearch) o, si no n'hi ha, marca els termes de la
 * consulta (insensible a accents i majúscules).
 */
export function Ressaltat({ text, consulta, className = "" }: { text: string; consulta?: string; className?: string }) {
  const markCls = "bg-amber-100 text-text-primary rounded-[2px] px-[1px]";
  if (text.includes("<mark>")) {
    const parts = text.split(/<\/?mark>/);
    return (
      <span className={className}>
        {parts.map((p, i) => (i % 2 === 1 ? <mark key={i} className={markCls}>{p}</mark> : <Fragment key={i}>{p}</Fragment>))}
      </span>
    );
  }
  const termes = (consulta ?? "").split(/\s+/).map((t) => plega(t)).filter((t) => t.length >= 2);
  if (!termes.length) return <span className={className}>{text}</span>;
  const pla = plega(text);
  const marques: Array<[number, number]> = [];
  for (const t of termes) {
    let i = pla.indexOf(t);
    while (i >= 0) {
      marques.push([i, i + t.length]);
      i = pla.indexOf(t, i + t.length);
    }
  }
  marques.sort((a, b) => a[0] - b[0]);
  const out: React.ReactNode[] = [];
  let pos = 0;
  for (const [a, b] of marques) {
    if (a < pos) continue;
    if (a > pos) out.push(text.slice(pos, a));
    out.push(<mark key={a} className={markCls}>{text.slice(a, b)}</mark>);
    pos = b;
  }
  out.push(text.slice(pos));
  return <span className={className}>{out}</span>;
}

// ─── Resultat ─────────────────────────────────────────────────────────────────

export interface ResultatCercaView {
  id: string;
  tipus: string;
  titol: string;
  /** Fragment amb context (pot dur <mark>…</mark>) */
  fragment?: string | null;
  institucio?: { nom: string; color?: string | null; sigla?: string | null; logo?: string | null } | null;
  data?: string | Date | null;
  /** Import formatat */
  import?: string | null;
  href?: string | null;
  /** URL externa de la font */
  fontUrl?: string | null;
  /** Etiquetes extra (expedient, estat...) */
  etiquetes?: string[];
}

export function ResultatCerca({ r, consulta, className = "" }: { r: ResultatCercaView; consulta?: string; className?: string }) {
  const t = tipusResultat(r.tipus);
  const Icon = t.icon;
  const Titol = r.href ? "a" : "span";
  return (
    <li className={`group flex items-start gap-12 px-14 sm:px-16 py-12 min-w-0 hover:bg-background/60 transition-colors ${className}`}>
      <span className={`w-[32px] h-[32px] rounded-small hidden sm:flex items-center justify-center shrink-0 ${t.cls}`} aria-hidden>
        <Icon size={15} />
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-secondary">
          <span className="font-semibold uppercase tracking-[0.8px] text-[10px]">{t.label}</span>
          {r.institucio && (
            <span className="inline-flex items-center gap-4 min-w-0">
              <InstitucioLogo nom={r.institucio.nom} color={r.institucio.color} sigla={r.institucio.sigla} logo={r.institucio.logo} size={16} className="!shadow-none" />
              <span className="truncate max-w-[180px]">{r.institucio.nom}</span>
            </span>
          )}
          {r.data && <span className="tabular-nums text-text-tertiary">{formatData(r.data, { any: true })}</span>}
        </div>
        <Titol
          {...(r.href ? { href: r.href } : {})}
          className={`block mt-3 text-[13.5px] font-semibold text-text-primary leading-snug ${r.href ? "hover:text-brand focus-visible:text-brand transition-colors" : ""}`}
        >
          <Ressaltat text={r.titol} consulta={consulta} />
        </Titol>
        {r.fragment && (
          <p className="mt-3 text-[12.5px] text-text-secondary leading-relaxed line-clamp-2">
            <Ressaltat text={r.fragment} consulta={consulta} />
          </p>
        )}
        {(r.etiquetes?.length || r.fontUrl) && (
          <div className="flex flex-wrap items-center gap-6 mt-6">
            {r.etiquetes?.map((e) => (
              <span key={e} className="inline-flex items-center h-[18px] px-6 rounded-[5px] bg-slate-100 text-[10.5px] font-medium text-slate-700 font-mono">
                {e}
              </span>
            ))}
            {r.fontUrl && (
              <a href={r.fontUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-[11px] text-text-tertiary hover:text-text-primary">
                Font original <ArrowUpRight size={10} aria-hidden />
              </a>
            )}
          </div>
        )}
      </div>
      {r.import && <span className="text-[13px] font-semibold text-text-primary tabular-nums whitespace-nowrap shrink-0">{r.import}</span>}
    </li>
  );
}

// ─── Facetes ──────────────────────────────────────────────────────────────────

export interface FacetGroup {
  key: string;
  label: string;
  opcions: Array<{ value: string; label: string; count: number; color?: string | null }>;
}

export type FacetSeleccio = Record<string, string[]>;

function FacetList({ facetes, seleccio, onToggle }: { facetes: FacetGroup[]; seleccio: FacetSeleccio; onToggle: (grup: string, valor: string) => void }) {
  const [oberts, setOberts] = useState<Record<string, boolean>>({});
  return (
    <div className="space-y-16">
      {facetes.map((g) => {
        const tots = oberts[g.key];
        const opcions = tots ? g.opcions : g.opcions.slice(0, 6);
        return (
          <fieldset key={g.key} className="min-w-0">
            <legend className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-6">{g.label}</legend>
            <ul className="space-y-1">
              {opcions.map((o) => {
                const on = seleccio[g.key]?.includes(o.value) ?? false;
                return (
                  <li key={o.value}>
                    <label className={`flex items-center gap-8 min-h-[32px] px-6 rounded-small cursor-pointer text-[12.5px] transition-colors ${on ? "bg-brand-light/60 text-text-primary" : "text-text-secondary hover:bg-background hover:text-text-primary"} ${o.count === 0 && !on ? "opacity-50" : ""}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => onToggle(g.key, o.value)}
                        className="w-[14px] h-[14px] rounded-[4px] border-slate-300 accent-[#0f4c81] shrink-0"
                      />
                      {o.color && <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ background: o.color }} aria-hidden />}
                      <span className="flex-1 truncate">{o.label}</span>
                      <span className="text-[11px] tabular-nums text-text-tertiary">{o.count.toLocaleString("ca-ES")}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            {g.opcions.length > 6 && (
              <button type="button" onClick={() => setOberts((x) => ({ ...x, [g.key]: !tots }))} className="mt-4 ml-6 text-[11.5px] font-semibold text-brand hover:underline">
                {tots ? "Mostra'n menys" : `Mostra'n ${g.opcions.length - 6} més`}
              </button>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}

/**
 * Disseny de resultats de cerca amb facetes: columna de filtres a escriptori
 * (≥ lg) i desplegable «Filtres» a mòbil; xips dels filtres actius a dalt.
 */
export function SearchLayout({
  facetes,
  seleccio,
  onToggle,
  onNeteja,
  capcalera,
  children,
  className = "",
}: {
  facetes: FacetGroup[];
  seleccio: FacetSeleccio;
  onToggle: (grup: string, valor: string) => void;
  onNeteja: () => void;
  /** Recompte i ordenació («128 resultats · Rellevància») */
  capcalera?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const [obert, setObert] = useState(false);
  const actius = facetes.flatMap((g) => (seleccio[g.key] ?? []).map((v) => ({ g, o: g.opcions.find((o) => o.value === v) ?? { value: v, label: v, count: 0 } })));
  return (
    <div className={`grid lg:grid-cols-[220px_1fr] gap-x-24 gap-y-12 items-start ${className}`}>
      <aside className="hidden lg:block sticky top-[72px]" aria-label="Filtres de la cerca">
        <FacetList facetes={facetes} seleccio={seleccio} onToggle={onToggle} />
      </aside>
      <div className="min-w-0 space-y-10">
        <div className="lg:hidden">
          <button
            type="button"
            aria-expanded={obert}
            onClick={() => setObert((v) => !v)}
            className="inline-flex items-center gap-6 h-[34px] px-12 rounded-small border border-border bg-surface text-[12.5px] font-semibold text-text-primary shadow-sm"
          >
            <SlidersHorizontal size={13} aria-hidden /> Filtres
            {actius.length > 0 && <span className="min-w-[18px] h-[18px] px-4 rounded-pill bg-brand text-white text-[10px] font-bold inline-flex items-center justify-center">{actius.length}</span>}
            <ChevronDown size={13} className={`text-text-tertiary transition-transform ${obert ? "rotate-180" : ""}`} aria-hidden />
          </button>
          {obert && (
            <div className="mt-8 rounded-card border border-border bg-surface shadow-card-md p-14">
              <FacetList facetes={facetes} seleccio={seleccio} onToggle={onToggle} />
            </div>
          )}
        </div>
        {(capcalera || actius.length > 0) && (
          <div className="flex flex-wrap items-center gap-6">
            {capcalera && <div className="text-[12px] text-text-secondary mr-auto">{capcalera}</div>}
            {actius.map(({ g, o }) => (
              <button
                key={`${g.key}:${o.value}`}
                type="button"
                onClick={() => onToggle(g.key, o.value)}
                className="inline-flex items-center gap-4 h-[26px] pl-8 pr-6 rounded-pill bg-brand-light border border-brand/20 text-[11.5px] font-medium text-brand hover:bg-brand/10 transition-colors"
                aria-label={`Treu el filtre ${g.label}: ${o.label}`}
              >
                <span className="text-brand/70">{g.label}:</span> {o.label}
                <X size={12} aria-hidden />
              </button>
            ))}
            {actius.length > 1 && (
              <button type="button" onClick={onNeteja} className="h-[26px] px-8 text-[11.5px] font-semibold text-text-secondary hover:text-text-primary">
                Neteja-ho tot
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** Contenidor de la llista de resultats (targeta amb separadors). */
export function ResultatsLlista({ children, label = "Resultats de la cerca", className = "" }: { children: React.ReactNode; label?: string; className?: string }) {
  return (
    <ol aria-label={label} className={`rounded-card border border-border bg-surface shadow-card divide-y divide-border overflow-hidden ${className}`}>
      {children}
    </ol>
  );
}
