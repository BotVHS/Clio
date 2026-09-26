"use client";

/**
 * Sol·licituds RGPD (accés, supressió, rectificació): registre, termini legal
 * de 30 dies, exportació ZIP de les dades de l'interessat i pla de supressió
 * revisable (no s'elimina res automàticament).
 */

import { useCallback, useEffect, useState } from "react";
import { Download, FileLock2, ListChecks, Loader2, Plus } from "lucide-react";
import { diesRestants, type PasPla, type SollicitudEstat, type SollicitudTipus } from "@/lib/gdpr-core";

interface Sollicitud {
  id: string;
  tipus: SollicitudTipus;
  subjecte: { email?: string; dni?: string; nom?: string };
  estat: SollicitudEstat;
  termini: string;
  resultat: { exportacio?: Record<string, unknown>; plaSupressio?: { generatAt: string; passos: number } } | null;
  notes: string | null;
  createdAt: string;
}

const TIPUS_LABEL: Record<SollicitudTipus, string> = { ACCES: "Accés", SUPRESSIO: "Supressió", RECTIFICACIO: "Rectificació" };
const ESTAT_LABEL: Record<SollicitudEstat, string> = { PENDENT: "Pendent", EN_CURS: "En curs", COMPLETADA: "Completada", DENEGADA: "Denegada" };
const ACCIO_COLOR: Record<PasPla["accio"], string> = {
  ELIMINAR: "text-red-700 bg-red-50",
  ANONIMITZAR: "text-amber-800 bg-amber-50",
  REVISAR: "text-blue-700 bg-blue-50",
  CONSERVAR: "text-text-secondary bg-background",
};

const input = "w-full min-h-[36px] px-10 py-6 bg-surface border border-border rounded-small text-[13px] outline-none focus:border-brand";

export function RgpdAdminPanel() {
  const [rows, setRows] = useState<Sollicitud[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ tipus: "ACCES" as SollicitudTipus, email: "", dni: "", nom: "", notes: "" });
  const [saving, setSaving] = useState(false);
  const [plans, setPlans] = useState<Record<string, PasPla[] | "loading">>({});

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/rgpd");
    if (!res.ok) { setError("No s'han pogut carregar les sol·licituds"); return; }
    setRows(await res.json());
  }, []);

  useEffect(() => { load(); }, [load]);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/rgpd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tipus: form.tipus, subjecte: { email: form.email, dni: form.dni, nom: form.nom }, notes: form.notes }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { setError(d?.error ?? "No s'ha pogut registrar"); return; }
      setForm({ tipus: "ACCES", email: "", dni: "", nom: "", notes: "" });
      load();
    } finally {
      setSaving(false);
    }
  }

  async function canviarEstat(id: string, estat: SollicitudEstat) {
    const res = await fetch(`/api/admin/rgpd/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ estat }),
    });
    if (res.ok) load(); else setError("No s'ha pogut canviar l'estat");
  }

  async function pla(id: string) {
    setPlans((p) => ({ ...p, [id]: "loading" }));
    const res = await fetch(`/api/admin/rgpd/${id}/pla-supressio`, { method: "POST" });
    const d = await res.json().catch(() => null);
    if (!res.ok) { setError(d?.error ?? "No s'ha pogut generar el pla"); setPlans((p) => { const n = { ...p }; delete n[id]; return n; }); return; }
    setPlans((p) => ({ ...p, [id]: d.pla }));
    load();
  }

  return (
    <div className="space-y-20">
      <div className="flex items-start gap-10">
        <FileLock2 size={18} className="text-text-tertiary mt-2" />
        <p className="text-[13px] text-text-secondary max-w-xl leading-relaxed">
          Registre de sol·licituds d&apos;interessats (art. 15-17 RGPD). Termini de resposta: 30 dies.
          L&apos;exportació aplega Jovent, WhatsApp, documents del Drive i registres d&apos;auditoria.
          La supressió només genera un <strong>pla revisable</strong>: cap dada s&apos;elimina automàticament.
        </p>
      </div>

      <form onSubmit={crear} className="bg-surface border border-border rounded-card p-16 space-y-10">
        <h2 className="text-[13px] font-semibold text-text-primary">Nova sol·licitud</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-8">
          <select className={input} value={form.tipus} onChange={(e) => setForm({ ...form, tipus: e.target.value as SollicitudTipus })} aria-label="Tipus">
            {(Object.keys(TIPUS_LABEL) as SollicitudTipus[]).map((t) => <option key={t} value={t}>{TIPUS_LABEL[t]}</option>)}
          </select>
          <input className={input} placeholder="Correu electrònic" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className={input} placeholder="DNI / NIE" value={form.dni} onChange={(e) => setForm({ ...form, dni: e.target.value })} />
          <input className={input} placeholder="Nom i cognoms" value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} />
        </div>
        <textarea className={`${input} resize-y`} rows={2} placeholder="Notes (canal de recepció, verificació d'identitat…)" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <div className="flex items-center justify-between gap-10">
          {error ? <p role="alert" className="text-[12px] text-red-700">{error}</p> : <span />}
          <button type="submit" disabled={saving} className="inline-flex items-center gap-6 px-14 min-h-[34px] rounded-small bg-brand text-white text-[13px] font-medium disabled:opacity-50">
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Registrar
          </button>
        </div>
      </form>

      {!rows ? (
        <div className="h-[80px] bg-surface border border-border rounded-card animate-pulse" />
      ) : rows.length === 0 ? (
        <p className="text-[13px] text-text-secondary">No hi ha cap sol·licitud registrada.</p>
      ) : (
        <ul className="space-y-10">
          {rows.map((r) => {
            const dies = diesRestants(r.termini);
            const oberta = r.estat === "PENDENT" || r.estat === "EN_CURS";
            const plan = plans[r.id];
            return (
              <li key={r.id} className="bg-surface border border-border rounded-card p-14 space-y-8">
                <div className="flex flex-wrap items-center gap-8">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.5px] text-text-tertiary">{TIPUS_LABEL[r.tipus]}</span>
                  <span className="text-[13px] font-medium text-text-primary">
                    {[r.subjecte.nom, r.subjecte.email, r.subjecte.dni].filter(Boolean).join(" · ")}
                  </span>
                  <span className={`ml-auto text-[11px] px-6 py-[1px] rounded-pill ${!oberta ? "bg-background text-text-tertiary" : dies < 0 ? "bg-red-100 text-red-800" : dies <= 7 ? "bg-amber-100 text-amber-900" : "bg-background text-text-secondary"}`}>
                    {oberta ? (dies < 0 ? `Vençuda fa ${-dies} dies` : `${dies} dies de termini`) : `Termini ${new Date(r.termini).toLocaleDateString("ca-ES")}`}
                  </span>
                  <select
                    aria-label="Estat"
                    value={r.estat}
                    onChange={(e) => canviarEstat(r.id, e.target.value as SollicitudEstat)}
                    className="text-[12px] border border-border rounded-small px-6 py-4 bg-surface"
                  >
                    {(Object.keys(ESTAT_LABEL) as SollicitudEstat[]).map((e) => <option key={e} value={e}>{ESTAT_LABEL[e]}</option>)}
                  </select>
                </div>
                {r.notes && <p className="text-[12px] text-text-secondary whitespace-pre-wrap">{r.notes}</p>}
                {r.resultat?.exportacio && (
                  <p className="text-[11px] text-text-tertiary">
                    Última exportació: {Object.entries(r.resultat.exportacio).filter(([k]) => k !== "generatAt").map(([k, v]) => `${k} ${String(v)}`).join(" · ")}
                  </p>
                )}
                <div className="flex flex-wrap gap-8">
                  <a href={`/api/admin/rgpd/${r.id}/export`} className="inline-flex items-center gap-6 px-10 min-h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => setTimeout(load, 3000)}>
                    <Download size={13} /> Exportar dades (ZIP)
                  </a>
                  {r.tipus === "SUPRESSIO" && (
                    <button type="button" onClick={() => pla(r.id)} disabled={plan === "loading"} className="inline-flex items-center gap-6 px-10 min-h-[30px] rounded-small border border-border text-[12px] hover:bg-background disabled:opacity-50">
                      {plan === "loading" ? <Loader2 size={13} className="animate-spin" /> : <ListChecks size={13} />} Pla de supressió
                    </button>
                  )}
                </div>
                {Array.isArray(plan) && (
                  <div className="border-t border-border pt-8">
                    <p className="text-[12px] text-text-secondary mb-6">
                      Pla revisable ({plan.length} passos). Executa cada pas manualment des del mòdul corresponent i marca la sol·licitud com a completada.
                    </p>
                    <ul className="space-y-4">
                      {plan.map((p, i) => (
                        <li key={`${p.model}-${p.id}-${i}`} className="text-[12px] flex items-start gap-8">
                          <span className={`shrink-0 text-[10px] font-semibold px-6 py-[1px] rounded-pill ${ACCIO_COLOR[p.accio]}`}>{p.accio}</span>
                          <span><strong className="font-medium text-text-primary">{p.descripcio}</strong> — <span className="text-text-secondary">{p.motiu}</span></span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
