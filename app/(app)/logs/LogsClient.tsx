"use client";

import { Fragment, useState, useCallback, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Shield,
  Search,
  Filter,
  Download,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Info,
  AlertCircle,
  RefreshCw,
  Building2,
} from "lucide-react";
import { AuditDetails } from "@/components/auditoria/AuditDetails";
import { AUDIT_OUTCOME_LABELS, AUDIT_SEVERITY_LABELS, auditActionLabel, auditResourceLabel } from "@/lib/audit-labels";

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuditLogEntry {
  id: string;
  timestamp: string;
  userEmail: string | null;
  sessionId: string | null;
  action: string;
  resource: string;
  resourceId: string | null;
  details: Record<string, unknown> | null;
  ipAddress: string | null;
  userAgent: string | null;
  outcome: "SUCCESS" | "FAILURE" | "ERROR";
  severity: "DEBUG" | "INFO" | "WARN" | "ERROR" | "CRITICAL";
  espaiId: string | null;
}

interface FacetsResponse {
  actions: string[];
  resources: string[];
  espais: Array<{ id: string; slug: string; nom: string }>;
}

interface LogsResponse {
  logs: AuditLogEntry[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
}

interface Filters {
  search: string;
  action: string;
  resource: string;
  outcome: string;
  severity: string;
  userEmail: string;
  from: string;
  to: string;
  espaiId: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const EMPTY_FILTERS: Filters = {
  search: "", action: "", resource: "", outcome: "", severity: "",
  userEmail: "", from: "", to: "", espaiId: "",
};

// ─── Helpers visuals ──────────────────────────────────────────────────────────

function OutcomeBadge({ outcome }: { outcome: AuditLogEntry["outcome"] }) {
  const cfg = {
    SUCCESS: { label: "OK",     cls: "bg-green-50 text-green-700 border-green-200",  Icon: CheckCircle },
    FAILURE: { label: "FALLA",  cls: "bg-amber-50 text-amber-700 border-amber-200",  Icon: AlertTriangle },
    ERROR:   { label: "ERROR",  cls: "bg-red-50   text-red-700   border-red-200",    Icon: XCircle },
  }[outcome];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-4 px-6 py-2 rounded-full text-[11px] font-semibold border ${cfg.cls}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

function SeverityBadge({ severity }: { severity: AuditLogEntry["severity"] }) {
  const cfg = {
    DEBUG:    { label: "DEBUG",    cls: "bg-gray-50   text-gray-500   border-gray-200",    Icon: Info },
    INFO:     { label: "INFO",     cls: "bg-blue-50   text-blue-700   border-blue-200",    Icon: Info },
    WARN:     { label: "WARN",     cls: "bg-amber-50  text-amber-700  border-amber-200",   Icon: AlertTriangle },
    ERROR:    { label: "ERROR",    cls: "bg-red-50    text-red-700    border-red-200",     Icon: AlertCircle },
    CRITICAL: { label: "CRÍTIC",   cls: "bg-red-100   text-red-800    border-red-300",     Icon: AlertCircle },
  }[severity];
  const Icon = cfg.Icon;
  return (
    <span className={`inline-flex items-center gap-4 px-6 py-2 rounded-full text-[11px] font-semibold border ${cfg.cls}`}>
      <Icon size={11} />
      {cfg.label}
    </span>
  );
}

function formatTs(ts: string) {
  return new Date(ts).toLocaleString("ca-ES", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    timeZone: "Europe/Madrid",
  });
}

// ─── Component principal ──────────────────────────────────────────────────────

export function LogsClient() {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<Filters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const buildQuery = useCallback((f: Filters, p: number) => {
    const params = new URLSearchParams();
    params.set("page", String(p));
    params.set("limit", "50");
    if (f.search)    params.set("search",    f.search);
    if (f.action)    params.set("action",    f.action);
    if (f.resource)  params.set("resource",  f.resource);
    if (f.outcome)   params.set("outcome",   f.outcome);
    if (f.severity)  params.set("severity",  f.severity);
    if (f.userEmail) params.set("userEmail", f.userEmail);
    if (f.from)      params.set("from",      f.from);
    if (f.to)        params.set("to",        f.to);
    if (f.espaiId)   params.set("espaiId",   f.espaiId);
    return params.toString();
  }, []);

  const { data, isLoading, isFetching, refetch } = useQuery<LogsResponse, Error>({
    queryKey: ["audit-logs", applied, page],
    queryFn: async () => {
      const res = await fetch(`/api/logs?${buildQuery(applied, page)}`);
      if (!res.ok) throw new Error("Error obtenint logs");
      return res.json();
    },
    staleTime: 30_000,
  });

  // Accions i recursos realment registrats (substitueix les llistes fixes, que quedaven desfasades) i espais
  const { data: facets } = useQuery<FacetsResponse, Error>({
    queryKey: ["audit-logs-facets"],
    queryFn: async () => {
      const res = await fetch("/api/logs?facets=1");
      if (!res.ok) throw new Error("Error obtenint els filtres");
      return res.json();
    },
    staleTime: 5 * 60_000,
  });
  const espaisPerId = useMemo(() => new Map((facets?.espais ?? []).map((e) => [e.id, e])), [facets]);

  // Reset pàgina en canviar filtres
  useEffect(() => { setPage(1); }, [applied]);

  function applyFilters() {
    setApplied({ ...filters });
  }

  function resetFilters() {
    setFilters(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  }

  // Exporta TOTS els resultats filtrats (no només la pàgina visible); l'exportació queda auditada
  function exportCSV() {
    const params = new URLSearchParams(buildQuery(applied, 1));
    params.delete("page");
    params.delete("limit");
    params.set("format", "csv");
    const a = document.createElement("a");
    a.href = `/api/logs?${params.toString()}`;
    a.click();
  }

  const hasActiveFilters = Object.values(applied).some(Boolean);
  const { logs = [], pagination } = data ?? {};

  return (
    <div className="max-w-[1400px] mx-auto">
      {/* Capçalera */}
      <div className="flex flex-wrap items-center justify-between gap-12 mb-24">
        <div className="flex items-center gap-12">
          <Shield size={22} className="text-brand" strokeWidth={1.5} />
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-text-primary">Registre d&apos;Auditoria</h1>
            <p className="text-[12px] text-text-tertiary mt-2">ISO/IEC 27001:2022 · A.8.15 – Logging and monitoring</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-8">
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="flex items-center gap-6 px-12 py-8 rounded-card text-[13px] text-text-secondary hover:text-text-primary hover:bg-background border border-border transition-colors"
          >
            <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />
            Actualitzar
          </button>
          <button
            onClick={exportCSV}
            disabled={!logs.length}
            title="Exporta tots els resultats filtrats (fins a 10.000)"
            className="flex items-center gap-6 px-12 py-8 rounded-card text-[13px] text-text-secondary hover:text-text-primary hover:bg-background border border-border transition-colors disabled:opacity-40"
          >
            <Download size={14} />
            Exportar CSV
          </button>
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`flex items-center gap-6 px-12 py-8 rounded-card text-[13px] font-medium border transition-colors ${showFilters || hasActiveFilters ? "bg-brand-light text-brand border-brand/30" : "text-text-secondary hover:text-text-primary hover:bg-background border-border"}`}
          >
            <Filter size={14} />
            Filtres
            {hasActiveFilters && (
              <span className="ml-2 bg-brand text-white text-[10px] font-bold rounded-full w-[16px] h-[16px] flex items-center justify-center">
                {Object.values(applied).filter(Boolean).length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Panell de filtres */}
      {showFilters && (
        <div className="bg-surface border border-border rounded-card p-20 mb-20 space-y-16">
          {/* Cerca global */}
          <div className="relative">
            <Search size={14} className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary" />
            <input
              type="text"
              placeholder="Cercar per acció, recurs, email, IP…"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              onKeyDown={(e) => { if (e.key === "Enter") applyFilters(); }}
              className="w-full pl-36 pr-12 py-10 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary placeholder:text-text-tertiary"
            />
          </div>

          {/* Filtres en graella */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-12">
            <div>
              <label className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Acció</label>
              <select
                value={filters.action}
                onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary"
              >
                <option value="">Totes</option>
                {(facets?.actions ?? []).map((a) => <option key={a} value={a}>{auditActionLabel(a)} · {a}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Recurs</label>
              <select
                value={filters.resource}
                onChange={(e) => setFilters((f) => ({ ...f, resource: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary"
              >
                <option value="">Tots</option>
                {(facets?.resources ?? []).map((r) => <option key={r} value={r}>{auditResourceLabel(r)}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Resultat</label>
              <select
                value={filters.outcome}
                onChange={(e) => setFilters((f) => ({ ...f, outcome: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary"
              >
                <option value="">Tots</option>
                {Object.entries(AUDIT_OUTCOME_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Severitat</label>
              <select
                value={filters.severity}
                onChange={(e) => setFilters((f) => ({ ...f, severity: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary"
              >
                <option value="">Totes</option>
                {Object.entries(AUDIT_SEVERITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="logs-espai" className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Espai municipal</label>
              <select
                id="logs-espai"
                value={filters.espaiId}
                onChange={(e) => setFilters((f) => ({ ...f, espaiId: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary"
              >
                <option value="">Tots (i fora d&apos;espais)</option>
                <option value="__cap">Fora dels espais municipals</option>
                {(facets?.espais ?? []).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Email usuari</label>
              <input
                type="email"
                placeholder="usuari@exemple.com"
                value={filters.userEmail}
                onChange={(e) => setFilters((f) => ({ ...f, userEmail: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary placeholder:text-text-tertiary"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Des de</label>
              <input
                type="datetime-local"
                value={filters.from}
                onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Fins a</label>
              <input
                type="datetime-local"
                value={filters.to}
                onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
                className="w-full px-10 py-8 text-[13px] bg-background border border-border rounded-card focus:outline-none focus:ring-2 focus:ring-brand/30 text-text-primary"
              />
            </div>
          </div>

          {/* Botons d'acció */}
          <div className="flex items-center gap-8 pt-4">
            <button
              onClick={applyFilters}
              className="px-16 py-8 bg-brand text-white text-[13px] font-semibold rounded-card hover:bg-brand-hover transition-colors"
            >
              Aplicar filtres
            </button>
            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="px-16 py-8 text-[13px] text-text-secondary hover:text-text-primary hover:bg-background border border-border rounded-card transition-colors"
              >
                Eliminar filtres
              </button>
            )}
          </div>
        </div>
      )}

      {/* Resum */}
      {pagination && (
        <div className="flex items-center justify-between mb-16">
          <p className="text-[13px] text-text-tertiary">
            <span className="font-semibold text-text-primary">{pagination.total.toLocaleString("ca-ES")}</span> events
            {hasActiveFilters && " (filtrats)"}
          </p>
          {pagination.totalPages > 1 && (
            <p className="text-[12px] text-text-tertiary">
              Pàgina {pagination.page} de {pagination.totalPages}
            </p>
          )}
        </div>
      )}

      {/* Taula */}
      <div className="bg-surface border border-border rounded-card overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-48 text-text-tertiary text-[14px]">
            Carregant registres…
          </div>
        ) : !logs.length ? (
          <div className="flex flex-col items-center justify-center py-48 text-text-tertiary gap-8">
            <Shield size={32} strokeWidth={1} />
            <p className="text-[14px]">No hi ha registres que coincideixin amb els filtres aplicats.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b border-border bg-background">
                  <th className="px-16 py-12 text-left text-[11px] font-semibold text-text-tertiary uppercase tracking-wide whitespace-nowrap">Timestamp (CET)</th>
                  <th className="px-16 py-12 text-left text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">Usuari</th>
                  <th className="px-16 py-12 text-left text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">Acció</th>
                  <th className="px-16 py-12 text-left text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">Recurs</th>
                  <th className="px-16 py-12 text-left text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">Resultat</th>
                  <th className="px-16 py-12 text-left text-[11px] font-semibold text-text-tertiary uppercase tracking-wide">Severitat</th>
                  <th className="px-16 py-12 text-left text-[11px] font-semibold text-text-tertiary uppercase tracking-wide whitespace-nowrap">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {logs.map((log) => (
                  <Fragment key={log.id}>
                    <tr
                      onClick={() => setExpanded(expanded === log.id ? null : log.id)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setExpanded(expanded === log.id ? null : log.id); } }}
                      tabIndex={0}
                      aria-expanded={expanded === log.id}
                      className={`cursor-pointer transition-colors ${expanded === log.id ? "bg-brand-light/40" : "hover:bg-background"} ${log.severity === "CRITICAL" ? "bg-red-50/50" : ""}`}
                    >
                      <td className="px-16 py-10 font-mono text-[12px] text-text-tertiary whitespace-nowrap">
                        {formatTs(log.timestamp)}
                      </td>
                      <td className="px-16 py-10">
                        <div className="text-text-primary truncate max-w-[180px] text-[12px]">{log.userEmail ?? "sistema"}</div>
                      </td>
                      <td className="px-16 py-10">
                        <div className="text-[12px] text-text-primary">{auditActionLabel(log.action)}</div>
                        <div className="font-mono text-[10px] text-text-tertiary">{log.action}</div>
                      </td>
                      <td className="px-16 py-10">
                        <span className="text-text-secondary">{auditResourceLabel(log.resource)}</span>
                        {log.espaiId && (
                          <div className="inline-flex items-center gap-4 ml-6 px-6 py-[1px] rounded-full bg-brand-light text-brand text-[10px] font-semibold align-middle">
                            <Building2 size={10} aria-hidden />
                            {espaisPerId.get(log.espaiId)?.slug ?? log.espaiId.slice(0, 8)}
                          </div>
                        )}
                        {log.resourceId && (
                          <div className="font-mono text-[11px] text-text-tertiary truncate max-w-[120px]">{log.resourceId}</div>
                        )}
                      </td>
                      <td className="px-16 py-10">
                        <OutcomeBadge outcome={log.outcome} />
                      </td>
                      <td className="px-16 py-10">
                        <SeverityBadge severity={log.severity} />
                      </td>
                      <td className="px-16 py-10 font-mono text-[12px] text-text-tertiary whitespace-nowrap">
                        {log.ipAddress ?? "—"}
                      </td>
                    </tr>

                    {/* Fila expandida amb detalls */}
                    {expanded === log.id && (
                      <tr className="bg-brand-light/20">
                        <td colSpan={7} className="px-16 py-16">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
                            {log.details && (
                              <div>
                                <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Detalls</p>
                                <AuditDetails details={log.details} />
                              </div>
                            )}
                            {log.userAgent && (
                              <div>
                                <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">User Agent</p>
                                <p className="text-[12px] text-text-secondary font-mono break-all bg-background border border-border rounded-card p-12">{log.userAgent}</p>
                              </div>
                            )}
                            <div>
                              <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">ID Registre</p>
                              <p className="text-[12px] font-mono text-text-tertiary">{log.id}</p>
                            </div>
                            {log.sessionId && (
                              <div>
                                <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">ID Sessió</p>
                                <p className="text-[12px] font-mono text-text-tertiary">{log.sessionId}</p>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Paginació */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between mt-16">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="flex items-center gap-6 px-12 py-8 text-[13px] text-text-secondary hover:text-text-primary hover:bg-surface border border-border rounded-card transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ChevronLeft size={14} />
            Anterior
          </button>

          <div className="flex items-center gap-4">
            {Array.from({ length: Math.min(7, pagination.totalPages) }, (_, i) => {
              // Finestra de 7 pàgines centrada en l'actual (abans sempre 1-7: no es podia saltar més enllà)
              const start = Math.max(1, Math.min(page - 3, pagination.totalPages - 6));
              const p = start + i;
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-[32px] h-[32px] text-[13px] rounded-card transition-colors ${p === page ? "bg-brand text-white font-semibold" : "text-text-secondary hover:bg-surface border border-border"}`}
                >
                  {p}
                </button>
              );
            })}
            {pagination.totalPages > 7 && page + 3 < pagination.totalPages && (
              <button
                onClick={() => setPage(pagination.totalPages)}
                className="text-text-tertiary hover:text-text-primary text-[13px] px-4"
              >
                …{pagination.totalPages}
              </button>
            )}
          </div>

          <button
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
            disabled={page >= pagination.totalPages}
            className="flex items-center gap-6 px-12 py-8 text-[13px] text-text-secondary hover:text-text-primary hover:bg-surface border border-border rounded-card transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Següent
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
