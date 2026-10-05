"use client";

/**
 * Configuració → Auditoria: registre d'auditoria de l'espai municipal (qui ha
 * fet què, quan i des d'on). Filtres, paginació amb cursor, estadístiques del
 * període (events per dia, usuaris més actius, fallades i denegacions), detall
 * de cada event i exportació CSV (que també queda auditada).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, CheckCircle2, Download, Filter, Loader2, RefreshCw, Search, ShieldAlert, ScrollText, X, XCircle,
} from "lucide-react";
import { AuditDetails } from "@/components/auditoria/AuditDetails";
import { AUDIT_OUTCOME_LABELS, AUDIT_SEVERITY_LABELS, PARLAMENT_AUDIT_CATEGORIES, auditResourceLabel } from "@/lib/audit-labels";
import type { AuditoriaResponse, AuditoriaStatsResponse, EventAuditoria } from "@/lib/parlament-espai-auditoria";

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
  const color = to === "danger" ? "text-red-700" : to === "warn" ? "text-amber-700" : "text-text-primary";
  return (
    <div className="rounded-card border border-border bg-surface p-12">
      <p className="text-[11px] text-text-tertiary">{label}</p>
      <p className={`mt-2 text-[20px] font-semibold tabular-nums ${color}`}>{typeof valor === "number" ? valor.toLocaleString("ca-ES") : valor}</p>
    </div>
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

  // Tanca el detall amb Escape
  useEffect(() => {
    if (!obert) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setObert(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [obert]);

  const camp = "w-full h-[34px] px-10 text-[13px] bg-surface border border-border rounded-small focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary";
  const etiqueta = "block text-[11px] font-semibold text-text-tertiary mb-4";
  const st = stats?.stats;

  return (
    <section aria-labelledby="auditoria-titol" className="space-y-16">
      <div className="flex flex-wrap items-start justify-between gap-12">
        <div>
          <h2 id="auditoria-titol" className="flex items-center gap-8 text-[15px] font-semibold text-text-primary">
            <ScrollText size={16} className="text-brand" aria-hidden /> Auditoria
          </h2>
          <p className="mt-4 text-[12px] text-text-secondary max-w-[640px]">
            Qui ha fet què, quan i des d&apos;on dins d&apos;aquest espai parlamentari. Els registres estan signats i no es poden modificar (ISO/IEC 27001 · A.8.15).
          </p>
        </div>
        <div className="flex items-center gap-8">
          <button
            type="button"
            onClick={() => void carrega()}
            disabled={carregant}
            className="inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] text-text-secondary hover:text-text-primary hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <RefreshCw size={13} className={carregant ? "animate-spin" : ""} aria-hidden />
            <span className="hidden sm:inline">Actualitza</span>
          </button>
          <a
            href={`${apiBase}/auditoria?${queryDe(filtres, { format: "csv" })}`}
            className="inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Download size={13} aria-hidden /> CSV
          </a>
        </div>
      </div>

      {/* Estadístiques del període */}
      {st ? (
        <div className="space-y-10">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8">
            <Tile label="Events (període)" valor={st.parcial ? `${st.total.toLocaleString("ca-ES")}+` : st.total} />
            <Tile label="Fallades i errors" valor={st.fallades} to={st.fallades ? "warn" : undefined} />
            <Tile label="Accessos denegats" valor={st.denegacions} to={st.denegacions ? "danger" : undefined} />
            <Tile label="Usuaris amb activitat" valor={st.usuarisActius} />
          </div>
          <div className="grid gap-8 md:grid-cols-[1fr_260px]">
            <div className="rounded-card border border-border bg-surface p-12">
              <EventsPerDia dies={st.perDia} />
            </div>
            <div className="rounded-card border border-border bg-surface p-12">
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
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-8" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[62px] rounded-card bg-slate-100 animate-pulse" />)}
        </div>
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
        <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-14 text-[13px] text-red-800">
          {error}{" "}
          <button type="button" onClick={() => void carrega()} className="font-semibold underline underline-offset-2">Torna-ho a provar</button>
        </div>
      ) : !dades ? (
        <div className="space-y-6" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-[52px] rounded-card bg-slate-100 animate-pulse" />)}
        </div>
      ) : !dades.events.length ? (
        <div className="rounded-card border border-dashed border-border p-24 text-center text-[13px] text-text-secondary">
          <ShieldAlert size={22} className="mx-auto mb-6 text-text-tertiary" aria-hidden />
          Cap event amb aquests filtres.
        </div>
      ) : (
        <div className={`rounded-card border border-border bg-surface overflow-hidden ${carregant ? "opacity-60" : ""}`}>
          <ul className="divide-y divide-border">
            {dades.events.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => setObert(e)}
                  className={`w-full text-left px-12 py-10 flex items-start gap-10 hover:bg-slate-50 focus-visible:outline-none focus-visible:bg-brand-light/50 ${obert?.id === e.id ? "bg-brand-light/40" : ""}`}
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
      {obert && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="auditoria-detall-titol">
          <button type="button" aria-label="Tanca el detall" className="absolute inset-0 bg-slate-900/30" onClick={() => setObert(null)} />
          <div className="relative mt-auto sm:mt-0 w-full sm:w-[460px] max-h-[88vh] sm:max-h-none sm:h-full bg-surface shadow-card-hover rounded-t-card sm:rounded-none overflow-y-auto">
            <div className="sticky top-0 bg-surface border-b border-border px-16 py-12 flex items-start gap-10">
              <IconaResultat outcome={obert.outcome} />
              <div className="min-w-0 flex-1">
                <h3 id="auditoria-detall-titol" className="text-[14px] font-semibold text-text-primary">{obert.actionLabel}</h3>
                <p className="font-mono text-[11px] text-text-tertiary break-all">{obert.action}</p>
              </div>
              <button type="button" onClick={() => setObert(null)} autoFocus className="p-4 rounded text-text-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                <X size={16} aria-hidden /><span className="sr-only">Tanca</span>
              </button>
            </div>
            <div className="p-16 space-y-16">
              <dl className="grid grid-cols-[88px_1fr] gap-x-12 gap-y-8 text-[12px]">
                <dt className="text-text-tertiary">Quan</dt>
                <dd className="text-text-primary">{fmtComplet.format(new Date(obert.timestamp))}</dd>
                <dt className="text-text-tertiary">Qui</dt>
                <dd className="text-text-primary break-all">{obert.userEmail ?? "sistema"}{obert.userId && <span className="block font-mono text-[11px] text-text-tertiary">{obert.userId}</span>}</dd>
                <dt className="text-text-tertiary">Què</dt>
                <dd className="text-text-primary break-all">{obert.resourceLabel}{obert.resourceId && <span className="block font-mono text-[11px] text-text-tertiary">{obert.resourceId}</span>}</dd>
                <dt className="text-text-tertiary">Resultat</dt>
                <dd className="flex items-center gap-6 text-text-primary">{AUDIT_OUTCOME_LABELS[obert.outcome] ?? obert.outcome} <SeveritatBadge severity={obert.severity} /></dd>
                <dt className="text-text-tertiary">Des d&apos;on</dt>
                <dd className="text-text-primary">
                  <span className="font-mono">{obert.ipAddress ?? "—"}</span>
                  {obert.userAgent && <span className="block text-[11px] text-text-tertiary break-all">{obert.userAgent}</span>}
                </dd>
              </dl>
              <div>
                <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-8">Detalls</p>
                <AuditDetails details={obert.details} />
              </div>
              <p className="font-mono text-[10px] text-text-tertiary break-all">id {obert.id}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
