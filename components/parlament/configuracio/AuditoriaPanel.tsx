"use client";

/**
 * Configuració → Auditoria: registre d'auditoria de l'espai parlamentari (qui ha
 * fet què, quan i des d'on). Filtres, paginació amb cursor, estadístiques del
 * període (events per dia, usuaris més actius, fallades i denegacions), detall
 * de cada event i exportació CSV (que també queda auditada).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, Download, Filter, Loader2, RefreshCw, Search, ShieldAlert, XCircle,
} from "lucide-react";
import { AuditDetails } from "@/components/auditoria/AuditDetails";
import { AUDIT_OUTCOME_LABELS, AUDIT_SEVERITY_LABELS, PARLAMENT_AUDIT_CATEGORIES, auditResourceLabel } from "@/lib/audit-labels";
import type { AuditoriaResponse, AuditoriaStatsResponse, EventAuditoria } from "@/lib/parlament-espai-auditoria";
import { ActionButton, Drawer, EmptyState, ErrorState, SectionHeader, SectionLabel, SkeletonRows, SkeletonTiles, StatTile, ToolButton, fieldCls } from "../ui";

interface Filtres {
  desde: string;
  fins: string;
  usuari: string;
  categoria: string;
  recurs: string;
  resultat: string;
  severitat: string;
  q: string;
}

const BUITS: Filtres = { desde: "", fins: "", usuari: "", categoria: "", recurs: "", resultat: "", severitat: "", q: "" };

function queryDe(f: Filtres, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p.toString();
}

const fmtHora = new Intl.DateTimeFormat("ca-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
const fmtDia = new Intl.DateTimeFormat("ca-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" });
const fmtComplet = new Intl.DateTimeFormat("ca-ES", { dateStyle: "full", timeStyle: "medium", timeZone: "Europe/Madrid" });

function quan(ts: string): string {
  const d = new Date(ts);
  const avui = fmtDia.format(new Date());
  const dia = fmtDia.format(d);
  return dia === avui ? `avui ${fmtHora.format(d)}` : `${dia} ${fmtHora.format(d)}`;
}

function IconaResultat({ outcome }: { outcome: string }) {
  if (outcome === "SUCCESS") return <CheckCircle2 size={15} className="text-emerald-600 shrink-0" aria-label="Correcte" />;
  if (outcome === "FAILURE") return <AlertTriangle size={15} className="text-amber-600 shrink-0" aria-label="Denegat o fallit" />;
  return <XCircle size={15} className="text-red-600 shrink-0" aria-label="Error" />;
}

function SeveritatBadge({ severity }: { severity: string }) {
  const cls: Record<string, string> = {
    DEBUG: "bg-slate-50 text-slate-500 border-slate-200",
    INFO: "bg-sky-50 text-sky-700 border-sky-200",
    WARN: "bg-amber-50 text-amber-800 border-amber-200",
    ERROR: "bg-red-50 text-red-700 border-red-200",
    CRITICAL: "bg-red-100 text-red-800 border-red-300",
  };
  return (
    <span className={`inline-flex items-center px-6 py-[1px] rounded-pill border text-[10px] font-semibold ${cls[severity] ?? cls.INFO}`}>
      {AUDIT_SEVERITY_LABELS[severity] ?? severity}
    </span>
  );
}

// ─── Gràfic d'events per dia (SVG fet a mà) ──────────────────────────────────

function EventsPerDia({ dies }: { dies: AuditoriaStatsResponse["stats"]["perDia"] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...dies.map((d) => d.n));
  const W = 100;
  const H = 40;
  const bw = W / Math.max(1, dies.length);
  const sel = hover !== null ? dies[hover] : null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-8 mb-6 min-h-[18px]">
        <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">Events per dia</p>
        <p className="text-[11px] text-text-secondary tabular-nums" aria-live="polite">
          {sel ? (
            <>
              {fmtDia.format(new Date(`${sel.dia}T12:00:00Z`))}: <strong className="text-text-primary">{sel.n}</strong>
              {sel.fallades > 0 && <span className="text-amber-700"> · {sel.fallades} fallades</span>}
            </>
          ) : (
            <>màx. {max} / dia</>
          )}
        </p>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="w-full h-[64px] block"
        role="img"
        aria-label={`Events per dia: ${dies.map((d) => `${d.dia} ${d.n}`).join(", ")}`}
        onMouseLeave={() => setHover(null)}
      >
        <line x1="0" y1={H - 0.25} x2={W} y2={H - 0.25} stroke="#E8EDF3" strokeWidth="0.5" vectorEffect="non-scaling-stroke" />
        {dies.map((d, i) => {
          const h = d.n ? Math.max(1.2, (d.n / max) * (H - 2)) : 0;
          const hf = d.fallades ? Math.max(0.8, (d.fallades / max) * (H - 2)) : 0;
          const x = i * bw + bw * 0.15;
          const w = Math.max(0.4, bw * 0.7);
          return (
            <g key={d.dia} onMouseEnter={() => setHover(i)}>
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
              <rect x={x} y={H - h} width={w} height={h} rx={Math.min(0.8, w / 2)} fill={hover === i ? "#0a3a63" : "#0f4c81"} opacity={hover === null || hover === i ? 0.9 : 0.45} />
              {hf > 0 && <rect x={x} y={H - hf} width={w} height={hf} rx={Math.min(0.8, w / 2)} fill="#d97706" />}
            </g>
          );
        })}
      </svg>
      <div className="flex justify-between text-[10px] text-text-tertiary mt-4 tabular-nums">
        <span>{dies[0] ? fmtDia.format(new Date(`${dies[0].dia}T12:00:00Z`)) : ""}</span>
        <span className="inline-flex items-center gap-4">
          <span className="w-[8px] h-[8px] rounded-[2px] bg-[#d97706]" aria-hidden /> fallades / denegacions
        </span>
        <span>{dies.length ? fmtDia.format(new Date(`${dies[dies.length - 1].dia}T12:00:00Z`)) : ""}</span>
      </div>
    </div>
  );
}

function Tile({ label, valor, to }: { label: string; valor: number | string; to?: "warn" | "danger" }) {
  return (
    <StatTile
      label={label}
      value={typeof valor === "number" ? valor.toLocaleString("ca-ES") : valor}
      tone={to === "danger" ? "danger" : to === "warn" ? "warning" : "default"}
    />
  );
}

// ─── Panell ──────────────────────────────────────────────────────────────────

export function AuditoriaPanel({ apiBase }: { apiBase: string }) {
  const [filtres, setFiltres] = useState<Filtres>(BUITS);
  const [qText, setQText] = useState("");
  const [mostraFiltres, setMostraFiltres] = useState(false);
  const [dades, setDades] = useState<AuditoriaResponse | null>(null);
  const [stats, setStats] = useState<AuditoriaStatsResponse | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [mesCarregant, setMesCarregant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [obert, setObert] = useState<EventAuditoria | null>(null);
  const peticio = useRef(0);

  // Cerca lliure amb retard (no una petició per tecla)
  useEffect(() => {
    const t = setTimeout(() => setFiltres((f) => (f.q === qText.trim() ? f : { ...f, q: qText.trim() })), 350);
    return () => clearTimeout(t);
  }, [qText]);

  const carrega = useCallback(async () => {
    const id = ++peticio.current;
    setCarregant(true);
    setError(null);
    try {
      const [r, s] = await Promise.all([
        fetch(`${apiBase}/auditoria?${queryDe(filtres)}`, { cache: "no-store" }),
        fetch(`${apiBase}/auditoria?${queryDe(filtres, { vista: "stats" })}`, { cache: "no-store" }),
      ]);
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      const body = (await r.json()) as AuditoriaResponse;
      const st = s.ok ? ((await s.json()) as AuditoriaStatsResponse) : null;
      if (id !== peticio.current) return;
      setDades(body);
      setStats(st);
    } catch (e) {
      if (id === peticio.current) setError(e instanceof Error ? e.message : "No s'ha pogut carregar l'auditoria");
    } finally {
      if (id === peticio.current) setCarregant(false);
    }
  }, [apiBase, filtres]);

  useEffect(() => {
    void carrega();
  }, [carrega]);

  const mes = async () => {
    if (!dades?.nextCursor || mesCarregant) return;
    setMesCarregant(true);
    try {
      const r = await fetch(`${apiBase}/auditoria?${queryDe(filtres, { cursor: dades.nextCursor })}`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      const body = (await r.json()) as AuditoriaResponse;
      setDades((d) => (d ? { ...d, events: [...d.events, ...body.events], nextCursor: body.nextCursor } : body));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'han pogut carregar més events");
    } finally {
      setMesCarregant(false);
    }
  };

  const actius = useMemo(() => Object.entries(filtres).filter(([k, v]) => v && k !== "q").length, [filtres]);
  const set = (k: keyof Filtres) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFiltres((f) => ({ ...f, [k]: e.target.value }));
  const neteja = () => {
    setFiltres(BUITS);
    setQText("");
  };

  const camp = `${fieldCls} h-[34px]`;
  const etiqueta = "block text-[11px] font-medium text-text-secondary mb-4";
  const st = stats?.stats;

  return (
    <section aria-labelledby="auditoria-titol" className="space-y-16">
      <SectionHeader
        id="auditoria-titol"
        title="Auditoria"
        description="Qui ha fet què, quan i des d'on dins d'aquest espai parlamentari. Els registres estan signats i no es poden modificar (ISO/IEC 27001 · A.8.15)."
        actions={
          <>
            <ToolButton onClick={() => void carrega()} disabled={carregant} aria-label="Actualitza">
              <RefreshCw size={13} className={carregant ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden />
              <span className="hidden sm:inline">Actualitza</span>
            </ToolButton>
            <a
              href={`${apiBase}/auditoria?${queryDe(filtres, { format: "csv" })}`}
              className="inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-slate-50 hover:border-slate-300 transition-colors"
            >
              <Download size={13} aria-hidden /> Exporta CSV
            </a>
          </>
        }
      />

      {/* Estadístiques del període */}
      {st ? (
        <div className="space-y-10">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-10">
            <Tile label="Events (període)" valor={st.parcial ? `${st.total.toLocaleString("ca-ES")}+` : st.total} />
            <Tile label="Fallades i errors" valor={st.fallades} to={st.fallades ? "warn" : undefined} />
            <Tile label="Accessos denegats" valor={st.denegacions} to={st.denegacions ? "danger" : undefined} />
            <Tile label="Usuaris amb activitat" valor={st.usuarisActius} />
          </div>
          <div className="grid grid-cols-1 gap-10 md:grid-cols-[minmax(0,1fr)_280px]">
            <div className="rounded-card border border-border bg-surface shadow-card p-16 min-w-0">
              <EventsPerDia dies={st.perDia} />
            </div>
            <div className="rounded-card border border-border bg-surface shadow-card p-16 min-w-0">
              <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-8">Usuaris més actius</p>
              {st.topUsuaris.length ? (
                <ol className="space-y-6">
                  {st.topUsuaris.map((u) => {
                    const max = st.topUsuaris[0]?.n || 1;
                    return (
                      <li key={u.userId ?? u.email ?? "—"}>
                        <button
                          type="button"
                          disabled={!u.userId}
                          onClick={() => u.userId && setFiltres((f) => ({ ...f, usuari: u.userId! }))}
                          className="w-full text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded"
                          title="Filtra per aquest usuari"
                        >
                          <span className="flex items-baseline justify-between gap-8 text-[12px]">
                            <span className="truncate text-text-primary group-hover:underline">{u.email ?? "sistema"}</span>
                            <span className="tabular-nums text-text-secondary">{u.n}</span>
                          </span>
                          <span className="mt-2 block h-[4px] rounded-full bg-slate-100 overflow-hidden">
                            <span className="block h-full bg-brand/70 rounded-full" style={{ width: `${(u.n / max) * 100}%` }} />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="text-[12px] text-text-tertiary">Cap activitat en aquest període.</p>
              )}
            </div>
          </div>
          {!filtres.desde && !filtres.fins && <p className="text-[11px] text-text-tertiary">Estadístiques dels darrers 30 dies (tria dates per canviar el període).</p>}
        </div>
      ) : carregant ? (
        <SkeletonTiles />
      ) : null}

      {/* Cerca i filtres */}
      <div className="space-y-10">
        <div className="flex gap-8">
          <label className="relative flex-1 min-w-0">
            <span className="sr-only">Cerca a l&apos;auditoria</span>
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden />
            <input
              type="search"
              value={qText}
              onChange={(e) => setQText(e.target.value)}
              placeholder="Cerca per acció, usuari, IP, id…"
              className="w-full h-[36px] pl-32 pr-10 text-[13px] bg-surface border border-border rounded-small focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary placeholder:text-text-tertiary"
            />
          </label>
          <button
            type="button"
            onClick={() => setMostraFiltres((v) => !v)}
            aria-expanded={mostraFiltres}
            aria-controls="auditoria-filtres"
            className={`inline-flex items-center gap-6 h-[36px] px-12 rounded-small border text-[12px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
              mostraFiltres || actius ? "border-brand/30 bg-brand-light text-brand" : "border-border bg-surface text-text-secondary hover:text-text-primary"
            }`}
          >
            <Filter size={13} aria-hidden /> Filtres
            {actius > 0 && <span className="min-w-[16px] h-[16px] px-4 rounded-full bg-brand text-white text-[10px] font-bold flex items-center justify-center">{actius}</span>}
          </button>
        </div>

        {mostraFiltres && (
          <div id="auditoria-filtres" className="rounded-card border border-border bg-background p-12 grid grid-cols-2 lg:grid-cols-4 gap-10">
            <div>
              <label htmlFor="aud-desde" className={etiqueta}>Des de</label>
              <input id="aud-desde" type="date" value={filtres.desde} onChange={set("desde")} className={camp} />
            </div>
            <div>
              <label htmlFor="aud-fins" className={etiqueta}>Fins a</label>
              <input id="aud-fins" type="date" value={filtres.fins} onChange={set("fins")} className={camp} />
            </div>
            <div className="col-span-2 lg:col-span-1">
              <label htmlFor="aud-usuari" className={etiqueta}>Usuari</label>
              <select id="aud-usuari" value={filtres.usuari} onChange={set("usuari")} className={camp}>
                <option value="">Tots</option>
                {(dades?.usuaris ?? []).map((u) => (
                  <option key={u.userId} value={u.userId}>{u.email ?? u.userId}</option>
                ))}
                {filtres.usuari && !(dades?.usuaris ?? []).some((u) => u.userId === filtres.usuari) && <option value={filtres.usuari}>{filtres.usuari}</option>}
              </select>
            </div>
            <div className="col-span-2 lg:col-span-1">
              <label htmlFor="aud-cat" className={etiqueta}>Categoria</label>
              <select id="aud-cat" value={filtres.categoria} onChange={set("categoria")} className={camp}>
                <option value="">Totes</option>
                {PARLAMENT_AUDIT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="aud-recurs" className={etiqueta}>Recurs</label>
              <select id="aud-recurs" value={filtres.recurs} onChange={set("recurs")} className={camp}>
                <option value="">Tots</option>
                {(dades?.recursos ?? []).map((r) => <option key={r} value={r}>{auditResourceLabel(r)}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="aud-res" className={etiqueta}>Resultat</label>
              <select id="aud-res" value={filtres.resultat} onChange={set("resultat")} className={camp}>
                <option value="">Tots</option>
                {Object.entries(AUDIT_OUTCOME_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="aud-sev" className={etiqueta}>Severitat</label>
              <select id="aud-sev" value={filtres.severitat} onChange={set("severitat")} className={camp}>
                <option value="">Totes</option>
                {Object.entries(AUDIT_SEVERITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={neteja}
                disabled={!actius && !qText}
                className="h-[34px] px-12 rounded-small border border-border bg-surface text-[12px] text-text-secondary hover:text-text-primary disabled:opacity-40"
              >
                Treu els filtres
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Llista d'events */}
      {error ? (
        <ErrorState title="No s'ha pogut carregar l'auditoria" message={error} onRetry={() => void carrega()} />
      ) : !dades ? (
        <SkeletonRows rows={5} avatar={false} />
      ) : !dades.events.length ? (
        <EmptyState
          compact
          icon={<ShieldAlert size={16} />}
          title="Cap event amb aquests filtres"
          text="Amplia el període o treu algun filtre."
          action={actius || qText ? <ActionButton size="sm" variant="secondary" onClick={neteja}>Treure els filtres</ActionButton> : undefined}
        />
      ) : (
        <div className={`rounded-card border border-border bg-surface shadow-card overflow-hidden transition-opacity motion-reduce:transition-none ${carregant ? "opacity-60" : ""}`} aria-busy={carregant || undefined}>
          <ul className="divide-y divide-border">
            {dades.events.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setObert(e)}
                  className={`w-full text-left px-16 py-12 flex items-start gap-10 hover:bg-slate-50 focus-visible:outline-none focus-visible:bg-brand-light/50 focus-visible:shadow-[inset_3px_0_0_#0f4c81] transition-colors ${obert?.id === e.id ? "bg-brand-light/40" : ""}`}
                >
                  <span className="mt-[2px]"><IconaResultat outcome={e.outcome} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-8 gap-y-2">
                      <span className="text-[13px] font-medium text-text-primary">{e.actionLabel}</span>
                      {e.severity !== "INFO" && <SeveritatBadge severity={e.severity} />}
                    </span>
                    <span className="mt-2 block text-[12px] text-text-secondary truncate">
                      {e.userEmail ?? "sistema"}
                      <span className="text-text-tertiary"> · {e.resourceLabel}{e.resourceId ? ` ${e.resourceId.slice(0, 10)}` : ""}</span>
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <time dateTime={e.timestamp} className="block text-[11px] text-text-secondary tabular-nums whitespace-nowrap">{quan(e.timestamp)}</time>
                    {e.ipAddress && <span className="hidden sm:block text-[11px] font-mono text-text-tertiary">{e.ipAddress}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {dades.nextCursor && (
            <div className="border-t border-border p-8 text-center">
              <button
                type="button"
                onClick={() => void mes()}
                disabled={mesCarregant}
                className="inline-flex items-center gap-6 h-[32px] px-14 rounded-small text-[12px] font-medium text-brand hover:bg-brand-light disabled:opacity-50"
              >
                {mesCarregant && <Loader2 size={13} className="animate-spin" aria-hidden />} Carrega&apos;n més
              </button>
            </div>
          )}
        </div>
      )}

      {/* Detall de l'event */}
      <Drawer
        open={!!obert}
        onClose={() => setObert(null)}
        label={obert ? `Detall de l'event: ${obert.actionLabel}` : "Detall de l'event"}
        width={480}
        header={
          obert && (
            <div className="flex items-start gap-10 px-20 pt-18 pb-14 pr-56">
              <span className="mt-[2px]"><IconaResultat outcome={obert.outcome} /></span>
              <div className="min-w-0 flex-1">
                <h3 id="auditoria-detall-titol" className="text-[15px] font-semibold text-text-primary">{obert.actionLabel}</h3>
                <p className="font-mono text-[11px] text-text-tertiary break-all mt-2">{obert.action}</p>
              </div>
            </div>
          )
        }
      >
        {obert && (
          <div className="px-20 py-18 space-y-20">
            <dl className="grid grid-cols-[88px_1fr] gap-x-12 gap-y-10 text-[13px]">
              <dt className="text-text-tertiary">Quan</dt>
              <dd className="text-text-primary">{fmtComplet.format(new Date(obert.timestamp))}</dd>
              <dt className="text-text-tertiary">Qui</dt>
              <dd className="text-text-primary break-all">{obert.userEmail ?? "sistema"}{obert.userId && <span className="block font-mono text-[11px] text-text-tertiary">{obert.userId}</span>}</dd>
              <dt className="text-text-tertiary">Què</dt>
              <dd className="text-text-primary break-all">{obert.resourceLabel}{obert.resourceId && <span className="block font-mono text-[11px] text-text-tertiary">{obert.resourceId}</span>}</dd>
              <dt className="text-text-tertiary">Resultat</dt>
              <dd className="flex flex-wrap items-center gap-6 text-text-primary">{AUDIT_OUTCOME_LABELS[obert.outcome] ?? obert.outcome} <SeveritatBadge severity={obert.severity} /></dd>
              <dt className="text-text-tertiary">Des d&apos;on</dt>
              <dd className="text-text-primary">
                <span className="font-mono text-[12px]">{obert.ipAddress ?? "—"}</span>
                {obert.userAgent && <span className="block text-[11px] text-text-tertiary break-all">{obert.userAgent}</span>}
              </dd>
            </dl>
            <div>
              <SectionLabel className="mb-8">Detalls</SectionLabel>
              <AuditDetails details={obert.details} />
            </div>
            <p className="font-mono text-[10px] text-text-tertiary break-all">id {obert.id}</p>
          </div>
        )}
      </Drawer>
    </section>
  );
}
