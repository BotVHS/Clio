"use client";

/**
 * Llistat d'alertes d'accés anòmal (/admin/seguretat/alertes) amb accions per
 * marcar-les com a revisades, descartar-les o reobrir-les.
 */

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RotateCcw, ShieldAlert, X } from "lucide-react";

type Estat = "OBERTA" | "REVISADA" | "DESCARTADA";

interface Alerta {
  id: string;
  regla: string;
  reglaLabel: string;
  severitat: "DEBUG" | "INFO" | "WARN" | "ERROR" | "CRITICAL";
  estat: Estat;
  detalls: Record<string, unknown>;
  createdAt: string;
  resoltAt: string | null;
  usuari: { id: string; name: string | null; email: string | null } | null;
  resoltPer: { id: string; name: string | null; email: string | null } | null;
}

const FILTRES: Array<{ id: Estat | "TOTES"; label: string }> = [
  { id: "OBERTA", label: "Obertes" },
  { id: "REVISADA", label: "Revisades" },
  { id: "DESCARTADA", label: "Descartades" },
  { id: "TOTES", label: "Totes" },
];

const SEV_CLASS: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800",
  ERROR: "bg-orange-100 text-orange-800",
  WARN: "bg-amber-50 text-amber-800",
  INFO: "bg-blue-50 text-blue-700",
  DEBUG: "bg-background text-text-secondary",
};

const DETALL_LABEL: Record<string, string> = {
  fitxers: "Fitxers", mb: "MB", finestraMin: "Finestra (min)", maxFitxers: "Límit fitxers", maxMb: "Límit MB",
  ips: "IPs", nit: "Nit", zona: "Zona", ip: "IP", xarxa: "Xarxa", accio: "Acció", xarxesConegudes: "Xarxes conegudes",
  familia: "Client", userAgent: "User-Agent", intents: "Intents", enllacos: "Enllaços", enllac: "Enllaç",
};

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });
}

function fmtValue(v: unknown): string {
  if (Array.isArray(v)) return v.join(", ");
  if (v === null || v === undefined) return "—";
  return String(v);
}

export function AlertesSeguretatPanel() {
  const [filtre, setFiltre] = useState<Estat | "TOTES">("OBERTA");
  const [alertes, setAlertes] = useState<Alerta[] | null>(null);
  const [counts, setCounts] = useState<Partial<Record<Estat, number>>>({});
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (cursor?: string) => {
    setError(null);
    try {
      const qs = new URLSearchParams({ estat: filtre, limit: "50", ...(cursor ? { cursor } : {}) });
      const res = await fetch(`/api/admin/seguretat/alertes?${qs}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setAlertes((prev) => (cursor && prev ? [...prev, ...data.alertes] : data.alertes));
      setCounts(data.counts ?? {});
      setNextCursor(data.nextCursor);
    } catch {
      setError("No s'han pogut carregar les alertes");
      setAlertes((prev) => prev ?? []);
    }
  }, [filtre]);

  useEffect(() => { setAlertes(null); load(); }, [load]);

  const setEstat = async (id: string, estat: Estat) => {
    setBusy(id);
    try {
      const res = await fetch(`/api/admin/seguretat/alertes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estat }),
      });
      if (!res.ok) { setError("No s'ha pogut actualitzar l'alerta"); return; }
      await load();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-16">
      <div className="flex items-start gap-10">
        <ShieldAlert size={18} className="text-text-tertiary mt-2" />
        <div>
          <h2 className="text-[15px] font-semibold text-text-primary">Alertes de seguretat</h2>
          <p className="text-[12px] text-text-secondary">
            Accessos anòmals detectats automàticament cada 5 minuts: descàrregues massives, accés nocturn,
            xarxes o dispositius nous i intents fallits a enllaços compartits.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-6" role="tablist" aria-label="Filtre d'estat">
        {FILTRES.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filtre === f.id}
            onClick={() => setFiltre(f.id)}
            className={`text-[12px] font-medium px-10 py-4 rounded-pill border transition-colors ${
              filtre === f.id ? "bg-text-primary text-white border-text-primary" : "bg-surface border-border text-text-secondary hover:text-text-primary"
            }`}
          >
            {f.label}
            {f.id !== "TOTES" && counts[f.id] ? <span className="ml-4 opacity-70">{counts[f.id]}</span> : null}
          </button>
        ))}
      </div>

      {error && <p role="alert" className="text-[12px] text-red-700">{error}</p>}

      {alertes === null ? (
        <div className="h-[120px] bg-surface border border-border rounded-card animate-pulse" />
      ) : alertes.length === 0 ? (
        <div className="bg-surface border border-border rounded-card px-16 py-24 text-center text-[13px] text-text-tertiary">
          Cap alerta {filtre === "OBERTA" ? "oberta" : "en aquest estat"}.
        </div>
      ) : (
        <ul className="space-y-8">
          {alertes.map((a) => (
            <li key={a.id} className="bg-surface border border-border rounded-card px-14 py-12 shadow-card">
              <div className="flex flex-wrap items-center gap-6">
                <span className={`text-[10px] font-bold uppercase tracking-wide px-6 py-[1px] rounded-pill ${SEV_CLASS[a.severitat] ?? SEV_CLASS.INFO}`}>
                  {a.severitat}
                </span>
                <span className="text-[13px] font-semibold text-text-primary">{a.reglaLabel}</span>
                <span className="text-[12px] text-text-tertiary ml-auto">{fmtDate(a.createdAt)}</span>
              </div>
              <p className="text-[12px] text-text-secondary mt-4">
                {a.usuari ? <>Usuari: <span className="text-text-primary">{a.usuari.name ?? a.usuari.email ?? a.usuari.id}</span>{a.usuari.email && a.usuari.name ? ` (${a.usuari.email})` : ""}</> : "Accés anònim"}
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-12 gap-y-2 mt-8 text-[12px]">
                {Object.entries(a.detalls ?? {}).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-text-tertiary">{DETALL_LABEL[k] ?? k}</dt>
                    <dd className="text-text-primary break-all">{fmtValue(v)}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex flex-wrap items-center gap-6 mt-10">
                {a.estat === "OBERTA" ? (
                  <>
                    <button type="button" disabled={busy === a.id} onClick={() => setEstat(a.id, "REVISADA")}
                      className="inline-flex items-center gap-4 text-[12px] font-medium px-10 py-4 rounded-small bg-text-primary text-white disabled:opacity-50">
                      {busy === a.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Revisada
                    </button>
                    <button type="button" disabled={busy === a.id} onClick={() => setEstat(a.id, "DESCARTADA")}
                      className="inline-flex items-center gap-4 text-[12px] font-medium px-10 py-4 rounded-small border border-border text-text-secondary hover:text-text-primary disabled:opacity-50">
                      <X size={12} /> Descartar
                    </button>
                  </>
                ) : (
                  <>
                    <span className="text-[12px] text-text-tertiary">
                      {a.estat === "REVISADA" ? "Revisada" : "Descartada"}
                      {a.resoltPer ? ` per ${a.resoltPer.name ?? a.resoltPer.email}` : ""}
                      {a.resoltAt ? ` · ${fmtDate(a.resoltAt)}` : ""}
                    </span>
                    <button type="button" disabled={busy === a.id} onClick={() => setEstat(a.id, "OBERTA")}
                      className="inline-flex items-center gap-4 text-[12px] text-text-secondary hover:text-text-primary ml-auto disabled:opacity-50">
                      <RotateCcw size={12} /> Reobrir
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {nextCursor && (
        <button type="button" onClick={() => load(nextCursor)} className="text-[12px] text-text-secondary hover:text-text-primary">
          Carregar-ne més
        </button>
      )}
    </div>
  );
}
