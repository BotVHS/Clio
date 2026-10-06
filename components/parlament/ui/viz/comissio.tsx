"use client";

/**
 * Pàgina de comissió: capçalera amb la composició (mesa de la comissió,
 * barra de membres per grup i avatars agrupats) i historial de sessions.
 */

import { useMemo } from "react";
import { CalendarDays, ChevronRight, Users } from "lucide-react";
import { PersonAvatar } from "../avatar";
import { CompositionBar } from "./charts";
import { DateBlock, HiSomMarker, RefPill, VideoBadge } from "./primitives";
import { VizEmptyState } from "./illustrations";
import { organ, type GrupRef } from "./tokens";
import { formatData, formatHora, plural } from "./format";

export interface MembreComissio {
  id: string;
  nom: string;
  foto?: string | null;
  grup: GrupRef;
  /** «President/a», «Vicepresident/a», «Secretari/ària», «Portaveu», «Membre» */
  carrec?: string | null;
  propi?: boolean;
  href?: string | null;
}

export interface ComissioView {
  nom: string;
  sigla?: string | null;
  /** «Legislativa», «De seguiment», «D'estudi»... */
  subtipus?: string | null;
  tipus?: string | null;
  ambits?: string | null;
  dataConstitucio?: string | null;
  membres: MembreComissio[];
  url?: string | null;
}

const ORDRE_MESA = [/^presiden/i, /^vicepresiden/i, /^secretar/i];
const esMesa = (c?: string | null) => !!c && ORDRE_MESA.some((r) => r.test(c));
const esPortaveu = (c?: string | null) => !!c && /portaveu/i.test(c);

/**
 * Capçalera de comissió: sigla, nom, tipus i constitució; mesa de la
 * comissió; barra de composició per grup i membres agrupats amb el portaveu.
 */
export function ComissioHeader({
  comissio,
  actions,
  stats,
  className = "",
}: {
  comissio: ComissioView;
  actions?: React.ReactNode;
  /** Indicadors extra a la dreta (sessions, iniciatives en tràmit...) */
  stats?: Array<{ label: string; value: React.ReactNode }>;
  className?: string;
}) {
  const o = organ(comissio.tipus ?? comissio.nom);
  const mesa = useMemo(
    () => comissio.membres.filter((m) => esMesa(m.carrec)).sort((a, b) => ORDRE_MESA.findIndex((r) => r.test(a.carrec ?? "")) - ORDRE_MESA.findIndex((r) => r.test(b.carrec ?? ""))),
    [comissio.membres]
  );
  const perGrup = useMemo(() => {
    const m = new Map<string, { grup: GrupRef; membres: MembreComissio[] }>();
    for (const x of comissio.membres) {
      const g = m.get(x.grup.label) ?? { grup: x.grup, membres: [] };
      g.membres.push(x);
      m.set(x.grup.label, g);
    }
    return Array.from(m.values()).sort((a, b) => b.membres.length - a.membres.length);
  }, [comissio.membres]);
  const propi = perGrup.find((g) => g.grup.propi);

  return (
    <section className={`rounded-card border border-border bg-surface shadow-card overflow-hidden ${className}`} aria-label={comissio.nom}>
      <div className="h-[4px]" style={{ background: o.color }} aria-hidden />
      <div className="px-16 sm:px-20 pt-16 pb-14 flex flex-wrap items-start gap-x-16 gap-y-12">
        <span className="w-[48px] h-[48px] rounded-card flex items-center justify-center text-white text-[12px] font-bold tracking-[0.3px] shrink-0 shadow-card" style={{ background: o.color }} aria-hidden>
          {(comissio.sigla ?? "").slice(0, 5) || <Users size={20} />}
        </span>
        <div className="flex-1 min-w-[220px]">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">{[o.label, comissio.subtipus].filter(Boolean).join(" · ")}</p>
          <h1 className="text-[19px] sm:text-[21px] font-bold tracking-[-0.3px] text-text-primary leading-tight mt-2">{comissio.nom}</h1>
          <p className="flex flex-wrap items-center gap-x-10 gap-y-4 mt-6 text-[12px] text-text-secondary">
            <span className="inline-flex items-center gap-4">
              <Users size={12} className="text-text-tertiary" aria-hidden /> {plural(comissio.membres.length, "membre", "membres")}
            </span>
            {comissio.dataConstitucio && (
              <span className="inline-flex items-center gap-4">
                <CalendarDays size={12} className="text-text-tertiary" aria-hidden /> Constituïda el {formatData(comissio.dataConstitucio, { any: true, llarg: true })}
              </span>
            )}
            {propi && <HiSomMarker grup={propi.grup} size="xs" label={`Hi som · ${propi.membres.length}`} />}
          </p>
          {comissio.ambits && <p className="text-[12.5px] text-text-secondary mt-8 leading-relaxed max-w-[720px] line-clamp-2">{comissio.ambits}</p>}
        </div>
        {(actions || stats) && (
          <div className="flex flex-col items-end gap-10 shrink-0">
            {actions && <div className="flex flex-wrap gap-8">{actions}</div>}
            {stats && (
              <dl className="flex gap-16">
                {stats.map((s) => (
                  <div key={s.label} className="text-right">
                    <dt className="text-[11px] text-text-secondary">{s.label}</dt>
                    <dd className="text-[20px] font-semibold tabular-nums text-text-primary leading-tight">{s.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-[minmax(0,320px)_1fr] border-t border-border">
        {/* Mesa */}
        <div className="px-16 sm:px-20 py-14 lg:border-r border-border">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-10">Mesa de la comissió</p>
          {mesa.length === 0 ? (
            <p className="text-[12px] text-text-tertiary">Sense dades de la mesa.</p>
          ) : (
            <ul className="space-y-10">
              {mesa.map((m) => (
                <li key={m.id} className="flex items-center gap-10 min-w-0">
                  <PersonAvatar nom={m.nom} foto={m.foto} color={m.grup.color} size={36} />
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-text-primary truncate">
                      {m.href ? <a href={m.href} className="hover:underline underline-offset-2">{m.nom}</a> : m.nom}
                    </p>
                    <p className="text-[11.5px] text-text-secondary flex items-center gap-5">
                      {m.carrec}
                      <span className="inline-flex items-center gap-3 font-semibold text-text-primary">
                        <span className="w-[6px] h-[6px] rounded-full" style={{ background: m.grup.color }} aria-hidden />
                        {m.grup.label}
                      </span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {/* Composició */}
        <div className="px-16 sm:px-20 py-14 border-t lg:border-t-0 border-border min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-10">Composició per grup</p>
          <CompositionBar data={perGrup.map((g) => ({ key: g.grup.label, label: g.grup.label, value: g.membres.length, color: g.grup.color, propi: g.grup.propi }))} showLegend={false} />
          <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-x-16 gap-y-10 mt-14">
            {perGrup.map((g) => {
              const portaveu = g.membres.find((m) => esPortaveu(m.carrec));
              return (
                <li key={g.grup.label} className={`flex items-center gap-10 min-w-0 rounded-small ${g.grup.propi ? "bg-amber-50/70 ring-1 ring-amber-200 -mx-6 px-6 py-4" : ""}`}>
                  <div className="flex -space-x-[8px] shrink-0" aria-hidden>
                    {g.membres.slice(0, 4).map((m) => (
                      <PersonAvatar key={m.id} nom={m.nom} foto={m.foto} color={g.grup.color} size={28} ring="white" />
                    ))}
                    {g.membres.length > 4 && (
                      <span className="w-[28px] h-[28px] rounded-full bg-slate-100 text-[10px] font-bold text-text-secondary inline-flex items-center justify-center ring-2 ring-white tabular-nums">+{g.membres.length - 4}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-text-primary flex items-center gap-5">
                      <span className="w-[7px] h-[7px] rounded-full" style={{ background: g.grup.color }} aria-hidden />
                      {g.grup.label}
                      <span className="text-text-tertiary tabular-nums font-medium">{g.membres.length}</span>
                    </p>
                    <p className="text-[11px] text-text-secondary truncate" title={g.membres.map((m) => m.nom).join(", ")}>
                      {portaveu ? <>Portaveu: {portaveu.nom}</> : g.membres.map((m) => m.nom.split(" ")[0]).join(", ")}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

export interface SessioHistorial {
  id: string;
  num: string | number;
  /** Data i hora d'inici (ISO) */
  data: string;
  caracter?: string | null;
  punts?: number | null;
  /** Resum dels acords («3 aprovats · 1 substanciat») */
  resum?: string | null;
  dspc?: string | null;
  dspcHref?: string | null;
  videoUrl?: string | null;
  hiSom?: boolean;
  /** CELEBRADA/TINGUDA, CONVOCADA, SUSPESA/CANCELLADA */
  estat?: string | null;
  href?: string | null;
}

/** Historial de sessions d'un òrgan (més recent a dalt), amb la propera destacada. */
export function SessionsHistory({
  sessions,
  ara = new Date(),
  grupPropi,
  onOpen,
  className = "",
}: {
  sessions: SessioHistorial[];
  ara?: Date;
  grupPropi?: GrupRef | null;
  onOpen?: (s: SessioHistorial) => void;
  className?: string;
}) {
  if (sessions.length === 0) return <VizEmptyState cas="sessio" compact title="Encara no hi ha sessions" text="Les sessions tingudes i convocades apareixeran aquí." className={className} />;
  const ordenades = [...sessions].sort((a, b) => (a.data < b.data ? 1 : -1));
  return (
    <ul className={`divide-y divide-border ${className}`}>
      {ordenades.map((s) => {
        const cancel = s.estat === "CANCELLADA" || s.estat === "SUSPESA";
        const futura = new Date(s.data) > ara && !cancel;
        const body = (
          <>
            <DateBlock data={s.data} tone={futura ? "brand" : cancel ? "muted" : "default"} className={cancel ? "line-through" : ""} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-text-primary flex flex-wrap items-center gap-x-8 gap-y-2">
                Sessió núm. {s.num}
                {s.caracter && <span className="text-[11.5px] font-medium text-text-secondary">{s.caracter}</span>}
                {futura && <span className="text-[10px] font-bold uppercase tracking-[1px] text-brand">Propera</span>}
                {cancel && <span className="text-[10px] font-bold uppercase tracking-[1px] text-red-700">{s.estat === "SUSPESA" ? "Suspesa" : "Desconvocada"}</span>}
              </p>
              <p className="text-[11.5px] text-text-secondary mt-2 tabular-nums">
                {formatData(s.data, { diaSetmana: true, any: true })} · {formatHora(s.data)}
                {s.punts ? ` · ${plural(s.punts, "punt", "punts")}` : ""}
                {s.resum ? ` · ${s.resum}` : ""}
              </p>
            </div>
            <div className="hidden sm:flex items-center gap-4 shrink-0">
              {s.hiSom && <HiSomMarker grup={grupPropi} size="xs" />}
              {s.dspc && <RefPill valor={s.dspc} href={onOpen || s.href ? null : s.dspcHref} />}
              {s.videoUrl && <VideoBadge />}
            </div>
            {(onOpen || s.href) && <ChevronRight size={15} className="text-text-tertiary shrink-0" aria-hidden />}
          </>
        );
        const cls = "flex items-center gap-12 py-10 min-h-[64px]";
        return (
          <li key={s.id}>
            {onOpen ? (
              <button type="button" onClick={() => onOpen(s)} className={`${cls} w-full text-left hover:bg-slate-50 -mx-8 px-8 rounded-small transition-colors focus-visible:outline-none focus-visible:bg-brand-light/50`}>
                {body}
              </button>
            ) : s.href ? (
              <a href={s.href} className={`${cls} hover:bg-slate-50 -mx-8 px-8 rounded-small transition-colors`}>
                {body}
              </a>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
