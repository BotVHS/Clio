"use client";

import { useState, useCallback, useEffect } from "react";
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
} from "lucide-react";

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
}

// ─── Constants ────────────────────────────────────────────────────────────────

// Mantingut en sincronia amb el tipus `AuditAction` de lib/audit-logger.ts
// (font de veritat, validada per __tests__/audit-coverage.test.ts).
const ACTIONS = [
  // Autenticació i sessió
  "AUTH_LOGIN", "AUTH_LOGOUT", "AUTH_LOGIN_FAILED", "AUTH_LOGIN_RATE_LIMITED",
  "TOKEN_REVOKED", "SESSION_REJECTED",
  // Seguretat transversal
  "PASSWORD_CHANGED", "PASSWORD_POLICY_REJECTED", "ACCOUNT_LOCKED", "ACCOUNT_UNLOCKED",
  "PRIVILEGE_ESCALATION_BLOCKED",
  // Auditoria (metaregistre)
  "AUDIT_LOGS_VIEW", "AUDIT_INTEGRITY_CHECK", "AUDIT_TAMPERING_DETECTED", "AUDIT_RETENTION_CLEANUP",
  // Usuaris (admin)
  "USER_LIST", "USER_CREATE", "USER_UPDATE", "USER_DELETE", "USER_ROLE_CHANGE",
  "USER_ACTIVATED", "USER_DEACTIVATED",
  // Permisos
  "MODULE_ACCESS_DENIED", "USER_PERMISSIONS_UPDATE", "PERMISSION_DENIED",
  // Intervencions
  "INTERVENCIO_LIST", "INTERVENCIO_VIEW", "INTERVENCIO_CREATE", "INTERVENCIO_UPDATE", "INTERVENCIO_DELETE",
  // Comissions
  "COMISSIO_LIST", "COMISSIO_CREATE",
  // Perfil propi
  "USER_PROFILE_UPDATE",
  // Cerca
  "CERCA_SEARCH", "CERCA_IA_SEARCH", "CERCA_IA_HISTORIAL",
  // Importació i processament
  "IMPORT_INTERVENCIONS", "EMBEDDINGS_GENERATE", "DATA_EXPORT",
  // Parlament
  "PARLAMENT_SYNC", "PARLAMENT_SEARCH", "PARLAMENT_SAVE",
  "PARLAMENT_PERSONS_LIST", "PARLAMENT_PERSONS_CREATE", "PARLAMENT_PERSONS_DELETE",
  "PARLAMENT_EXTRACT_TEXTS", "PARLAMENT_REEXTRACT",
  // Propostes de resolució
  "PROPOSTA_CREATE", "PROPOSTA_UPDATE", "PROPOSTA_DELETE", "PROPOSTA_IMPORT", "PROPOSTA_PROCESS_AI",
  // Municipi / Decrets d'Alcaldia
  "MUNICIPI_DECRET_IMPORT", "MUNICIPI_DECRET_VIEW", "MUNICIPI_DECRET_DELETE",
  "MUNICIPI_DECRET_PROCESS_AI", "MUNICIPI_DECRET_ANALISI",
  // Premsa
  "PREMSA_TERME_CREATE", "PREMSA_TERME_UPDATE", "PREMSA_TERME_DELETE",
  "PREMSA_PERIODIC_CREATE", "PREMSA_PERIODIC_UPDATE", "PREMSA_PERIODIC_DELETE", "PREMSA_CRON_RUN",
  // Manteniment
  "MEILISEARCH_REINDEX",
  // Xarxes Socials
  "XARXES_SOCIALS_COMPTES_LIST", "XARXES_SOCIALS_COMPTE_VIEW", "XARXES_SOCIALS_COMPTE_CREATE",
  "XARXES_SOCIALS_COMPTE_DELETE", "XARXES_SOCIALS_POSTS_LIST", "XARXES_SOCIALS_POST_VIEW",
  "XARXES_SOCIALS_POST_CREATE", "XARXES_SOCIALS_POST_DELETE", "XARXES_SOCIALS_POST_ANALISI",
  // Drive / Arxius
  "DRIVE_NODE_LIST", "DRIVE_NODE_VIEW", "DRIVE_FOLDER_CREATE", "DRIVE_FILE_UPLOAD", "DRIVE_FILE_DOWNLOAD",
  "DRIVE_NODE_RENAME", "DRIVE_NODE_MOVE", "DRIVE_NODE_DELETE", "DRIVE_NODE_RESTORE", "DRIVE_NODE_STAR",
  "DRIVE_SEARCH", "DRIVE_IA_PROCESS", "DRIVE_COMMENT_CREATE", "DRIVE_QUOTA_UPDATE", "DRIVE_TRASH_EMPTY",
  "DRIVE_NODE_UPDATE", "DRIVE_NODE_DUPLICATE", "DRIVE_VERSION_RESTORE",
  "DRIVE_SHARE_CREATE", "DRIVE_SHARE_DELETE", "DRIVE_SHARE_ACCESS", "DRIVE_SHARE_ACCESS_FAILED",
  // Jovent
  "JOVENT_MILITANT_CREATE", "JOVENT_MILITANT_UPDATE", "JOVENT_MILITANT_BAIXA",
  "JOVENT_MILITANT_IMPORT", "JOVENT_MILITANT_DELETE", "JOVENT_MILITANT_BULK_UPDATE",
  "JOVENT_PERMIS_ASSIGN", "JOVENT_PERMIS_REVOKE", "JOVENT_OBJECTIU_UPDATE", "JOVENT_INFORME_VIEW",
  // Grups d'usuaris
  "GRUP_CREATE", "GRUP_UPDATE", "GRUP_DELETE", "GRUP_MEMBRE_ADD", "GRUP_MEMBRE_REMOVE",
  // Territori (comarques i municipis)
  "COMARCA_CREATE", "COMARCA_UPDATE", "COMARCA_DELETE", "MUNICIPI_CREATE", "MUNICIPI_UPDATE", "MUNICIPI_DELETE",
  // WhatsApp
  "WHATSAPP_CONNECT", "WHATSAPP_DISCONNECT", "WHATSAPP_MESSAGE_SEND",
  // Alertes sistema
  "ALERT_CREATE", "ALERT_UPDATE", "ALERT_DELETE",
  // MCP (accés extern per IA)
  "MCP_APIKEY_CREATE", "MCP_APIKEY_REVOKE", "MCP_AUTH_FAILED", "MCP_TOOL_CALL",
  "MCP_OAUTH_CLIENT_REGISTER", "MCP_OAUTH_AUTHORIZE", "MCP_OAUTH_TOKEN_ISSUE",
  "MCP_OAUTH_TOKEN_REFRESH", "MCP_OAUTH_TOKEN_REVOKE", "MCP_OAUTH_AUTH_FAILED",
  // Base de Coneixement
  "CONEIXEMENT_DOCUMENT_UPLOAD", "CONEIXEMENT_DOCUMENT_UPDATE",
  "CONEIXEMENT_DOCUMENT_DELETE", "CONEIXEMENT_DOCUMENT_DOWNLOAD",
];

// Recursos (`resource`) realment emesos al codi (camp lliure, sense tipus dedicat).
const RESOURCES = [
  "Alert", "AuditLog", "Cerca", "CercaIAQuery", "Comarca", "Comissio", "CompteSocial",
  "DocumentConeixement", "DriveComentari", "EspaiMunicipal", "DriveNode", "DriveQuota", "Grup", "Intervencio",
  "JoventInforme", "JoventObjectiu", "JoventResponsable", "McpApiKey", "McpOAuthClient",
  "McpOAuthToken", "MilitantJove", "Module", "Municipi", "MunicipiDecret", "MunicipiColumna", "MunicipiMembre", "MunicipiRol", "MunicipiSprint", "MunicipiTasca", "Noticia",
  "ParlamentPerson", "Periodic", "PostSocial", "PropostaResolucio", "Session",
  "TermeMonitoratge", "User", "UserPermission", "WhatsAppMessage", "WhatsAppSession",
];

const EMPTY_FILTERS: Filters = {
  search: "", action: "", resource: "", outcome: "", severity: "",
  userEmail: "", from: "", to: "",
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

  function exportCSV() {
    if (!data?.logs.length) return;
    const header = ["timestamp", "userEmail", "action", "resource", "resourceId", "outcome", "severity", "ipAddress", "details"];
    const rows = data.logs.map((l) => [
      l.timestamp,
      l.userEmail ?? "",
      l.action,
      l.resource,
      l.resourceId ?? "",
      l.outcome,
      l.severity,
      l.ipAddress ?? "",
      l.details ? JSON.stringify(l.details) : "",
    ]);
    const escape = (v: unknown) => '"' + String(v).replace(/"/g, '""') + '"';
    const csv = [header, ...rows].map((r) => r.map(escape).join(",")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  const hasActiveFilters = Object.values(applied).some(Boolean);
  const { logs = [], pagination } = data ?? {};

  return (
    <div className="max-w-[1400px] mx-auto">
      {/* Capçalera */}
      <div className="flex items-center justify-between mb-24">
        <div className="flex items-center gap-12">
          <Shield size={22} className="text-brand" strokeWidth={1.5} />
          <div>
            <h1 className="text-[20px] font-bold tracking-tight text-text-primary">Registre d'Auditoria</h1>
            <p className="text-[12px] text-text-tertiary mt-2">ISO/IEC 27001:2022 · A.8.15 – Logging and monitoring</p>
          </div>
        </div>
        <div className="flex items-center gap-8">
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
                {ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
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
                {RESOURCES.map((r) => <option key={r} value={r}>{r}</option>)}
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
                <option value="SUCCESS">SUCCESS</option>
                <option value="FAILURE">FAILURE</option>
                <option value="ERROR">ERROR</option>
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
                <option value="DEBUG">DEBUG</option>
                <option value="INFO">INFO</option>
                <option value="WARN">WARN</option>
                <option value="ERROR">ERROR</option>
                <option value="CRITICAL">CRITICAL</option>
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
                  <>
                    <tr
                      key={log.id}
                      onClick={() => setExpanded(expanded === log.id ? null : log.id)}
                      className={`cursor-pointer transition-colors ${expanded === log.id ? "bg-brand-light/40" : "hover:bg-background"} ${log.severity === "CRITICAL" ? "bg-red-50/50" : ""}`}
                    >
                      <td className="px-16 py-10 font-mono text-[12px] text-text-tertiary whitespace-nowrap">
                        {formatTs(log.timestamp)}
                      </td>
                      <td className="px-16 py-10">
                        <div className="text-text-primary truncate max-w-[180px] text-[12px]">{log.userEmail ?? "sistema"}</div>
                      </td>
                      <td className="px-16 py-10">
                        <span className="font-mono text-[12px] text-text-primary">{log.action}</span>
                      </td>
                      <td className="px-16 py-10">
                        <span className="text-text-secondary">{log.resource}</span>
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
                      <tr key={`${log.id}-detail`} className="bg-brand-light/20">
                        <td colSpan={7} className="px-16 py-16">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
                            {log.details && (
                              <div>
                                <p className="text-[11px] font-semibold text-text-tertiary uppercase tracking-wide mb-6">Detalls</p>
                                <pre className="text-[12px] font-mono text-text-secondary bg-background border border-border rounded-card p-12 overflow-x-auto whitespace-pre-wrap break-words">
                                  {JSON.stringify(log.details, null, 2)}
                                </pre>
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
                  </>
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
              const p = i + 1;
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
            {pagination.totalPages > 7 && (
              <span className="text-text-tertiary text-[13px] px-4">…{pagination.totalPages}</span>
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
