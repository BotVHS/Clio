"use client";

import { useState, useEffect } from "react";
import { useToast } from "@/components/ui/Toast";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Trash2, Plus, RefreshCw, Eye, EyeOff, Rss, CheckCircle2, XCircle, Clock, ExternalLink, Pencil, X } from "lucide-react";

// ─── Premsa Admin Panel ───────────────────────────────────────────────────────

interface PeriodicAdmin {
  id: string;
  nom: string;
  zona: string;
  url: string;
  rssUrl: string | null;
  idioma: string;
  categoria: string;
  actiu: boolean;
  status: "OK" | "ERROR" | "PENDENT";
  lastCheckAt: string | null;
  lastOkAt: string | null;
  errorMsg: string | null;
  _count: { noticies: number };
}

const CATEGORIA_LABELS: Record<string, string> = {
  general: "General",
  esportiu: "Esportiu",
  economic: "Econòmic",
  comarcal: "Comarcal",
  estatal: "Estatal",
};

const STATUS_CONFIG = {
  OK: { label: "En línia", color: "text-green-600", icon: CheckCircle2 },
  ERROR: { label: "Error", color: "text-red-600", icon: XCircle },
  PENDENT: { label: "Pendent", color: "text-gray-500", icon: Clock },
};

export function PremsaAdminPanel() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [periodics, setPeriodics] = useState<PeriodicAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningCron, setRunningCron] = useState(false);
  const [runningRecover, setRunningRecover] = useState(false);
  const [cronResult, setCronResult] = useState<{ inserted: number; analyzed: number; errors: number; mode?: string } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    nom: "", zona: "", url: "", rssUrl: "", idioma: "ca", categoria: "general", actiu: true,
  });
  const [savingForm, setSavingForm] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("");

  async function loadPeriodics() {
    setLoading(true);
    try {
      const res = await fetch("/api/premsa/periodics?all=1");
      setPeriodics(await res.json());
    } catch { toastError("Error carregant periòdics"); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadPeriodics(); }, []); // eslint-disable-line

  async function runCron(mode: "normal" | "recover" = "normal") {
    if (mode === "recover") { setRunningRecover(true); } else { setRunningCron(true); }
    setCronResult(null);
    try {
      const res = await fetch("/api/premsa/cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setCronResult({ inserted: data.scraping?.inserted ?? 0, analyzed: data.analyzed ?? 0, errors: data.scraping?.errors ?? 0, mode });
      toastSuccess(
        mode === "recover"
          ? `Recuperació completada: ${data.scraping?.inserted ?? 0} notícies noves`
          : `Cicle completat: ${data.scraping?.inserted ?? 0} noves notícies`
      );
      await loadPeriodics();
    } catch (err) { toastError(err instanceof Error ? err.message : "Error"); }
    finally { if (mode === "recover") { setRunningRecover(false); } else { setRunningCron(false); } }
  }

  function openCreate() {
    setEditingId(null);
    setForm({ nom: "", zona: "", url: "", rssUrl: "", idioma: "ca", categoria: "general", actiu: true });
    setShowForm(true);
  }

  function openEdit(p: PeriodicAdmin) {
    setEditingId(p.id);
    setForm({ nom: p.nom, zona: p.zona, url: p.url, rssUrl: p.rssUrl ?? "", idioma: p.idioma, categoria: p.categoria, actiu: p.actiu });
    setShowForm(true);
  }

  async function saveForm() {
    if (!form.nom.trim() || !form.url.trim()) { toastError("Nom i URL són obligatoris"); return; }
    setSavingForm(true);
    try {
      const payload = { ...form, rssUrl: form.rssUrl.trim() || null };
      const res = editingId
        ? await fetch(`/api/premsa/periodics/${editingId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        : await fetch("/api/premsa/periodics", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || "Error"); }
      toastSuccess(editingId ? "Periòdic actualitzat" : "Periòdic afegit");
      setShowForm(false);
      await loadPeriodics();
    } catch (err) { toastError(err instanceof Error ? err.message : "Error desant"); }
    finally { setSavingForm(false); }
  }

  async function toggleActiu(p: PeriodicAdmin) {
    await fetch(`/api/premsa/periodics/${p.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actiu: !p.actiu }) });
    setPeriodics((prev) => prev.map((x) => x.id === p.id ? { ...x, actiu: !p.actiu } : x));
    toastSuccess(p.actiu ? `"${p.nom}" ocult` : `"${p.nom}" activat`);
  }

  async function deletePeriodicConfirm(id: string) {
    await fetch(`/api/premsa/periodics/${id}`, { method: "DELETE" });
    setPeriodics((prev) => prev.filter((p) => p.id !== id));
    setDeletingId(null);
    toastSuccess("Periòdic eliminat");
  }

  const stats = {
    total: periodics.length, actius: periodics.filter((p) => p.actiu).length,
    ok: periodics.filter((p) => p.status === "OK").length, errors: periodics.filter((p) => p.status === "ERROR").length,
  };
  const filtered = filterStatus ? periodics.filter((p) => filterStatus === "inactiu" ? !p.actiu : p.status === filterStatus) : periodics;

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-4 gap-8">
        {[{ label: "Total", value: stats.total }, { label: "Actius", value: stats.actius, c: "text-green-600" }, { label: "En línia", value: stats.ok, c: "text-green-600" }, { label: "Errors", value: stats.errors, c: stats.errors > 0 ? "text-red-500" : undefined }].map((s) => (
          <div key={s.label} className="bg-surface border border-border rounded-card px-12 py-8 text-center">
            <p className={`text-[22px] font-bold ${s.c || "text-text-primary"}`}>{s.value}</p>
            <p className="text-[11px] text-text-tertiary">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-8">
        <div className="flex items-center gap-8">
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="text-[13px] border border-border rounded-small px-8 py-4 bg-background text-text-primary">
            <option value="">Tots</option>
            <option value="OK">En línia</option>
            <option value="ERROR">Amb error</option>
            <option value="PENDENT">Pendent</option>
            <option value="inactiu">Inactius</option>
          </select>
          <button onClick={loadPeriodics} disabled={loading} className="flex items-center gap-6 text-[13px] px-10 py-6 border border-border rounded-small text-text-secondary hover:text-text-primary transition-colors">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Refrescar
          </button>
        </div>
        <div className="flex items-center gap-8">
          <Button size="sm" variant="secondary" onClick={() => runCron("recover")} loading={runningRecover} disabled={runningCron || runningRecover} title="Torna a fer el scraping de tots els periòdics per recuperar notícies perdudes">
            <RefreshCw size={13} /> {runningRecover ? "Recuperant..." : "Recuperar d'ahir"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => runCron("normal")} loading={runningCron} disabled={runningCron || runningRecover}>
            <Rss size={13} /> {runningCron ? "Executant..." : "Executar cicle ara"}
          </Button>
          <Button size="sm" onClick={openCreate}><Plus size={13} /> Afegir periòdic</Button>
        </div>
      </div>

      {cronResult && (
        <div className="flex items-center gap-16 text-[12px] bg-green-50 border border-green-200 rounded-card px-12 py-8">
          <CheckCircle2 size={14} className="text-green-600" />
          {cronResult.mode === "recover" && <span className="text-blue-600 font-medium text-[11px] uppercase tracking-wide">Recuperació</span>}
          <span className="text-green-700 font-medium">{cronResult.inserted} noves notícies importades</span>
          <span className="text-text-secondary">{cronResult.analyzed} analitzades per IA</span>
          {cronResult.errors > 0 && <span className="text-red-500">{cronResult.errors} periòdics amb error</span>}
        </div>
      )}

      {showForm && (
        <Card>
          <div className="flex items-center justify-between mb-12">
            <p className="text-section-label uppercase text-text-tertiary">{editingId ? "Editar periòdic" : "Nou periòdic"}</p>
            <button onClick={() => setShowForm(false)} className="text-text-tertiary hover:text-text-primary"><X size={16} /></button>
          </div>
          <div className="space-y-10">
            <div className="grid grid-cols-2 gap-8">
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Nom *</label>
                <input value={form.nom} onChange={(e) => setForm((f) => ({ ...f, nom: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="Ara, El Punt Avui..." />
              </div>
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Zona</label>
                <input value={form.zona} onChange={(e) => setForm((f) => ({ ...f, zona: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="Nacional (Catalunya)" />
              </div>
            </div>
            <div>
              <label className="text-[11px] text-text-tertiary uppercase mb-4 block">URL web *</label>
              <input value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="https://www.ara.cat" />
            </div>
            <div>
              <label className="text-[11px] text-text-tertiary uppercase mb-4 block">URL feed RSS/Atom</label>
              <input value={form.rssUrl} onChange={(e) => setForm((f) => ({ ...f, rssUrl: e.target.value }))}
                className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary" placeholder="https://... (deixar buit si no es coneix)" />
            </div>
            <div className="grid grid-cols-3 gap-8">
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Categoria</label>
                <select value={form.categoria} onChange={(e) => setForm((f) => ({ ...f, categoria: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none">
                  {Object.entries(CATEGORIA_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-text-tertiary uppercase mb-4 block">Idioma</label>
                <select value={form.idioma} onChange={(e) => setForm((f) => ({ ...f, idioma: e.target.value }))}
                  className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none">
                  <option value="ca">Català</option>
                  <option value="es">Castellà</option>
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-6 cursor-pointer">
                  <input type="checkbox" checked={form.actiu} onChange={(e) => setForm((f) => ({ ...f, actiu: e.target.checked }))} className="w-4 h-4 rounded" />
                  <span className="text-[13px] text-text-secondary">Actiu</span>
                </label>
              </div>
            </div>
            <div className="flex items-center gap-8 pt-4">
              <Button size="sm" onClick={saveForm} loading={savingForm}>{editingId ? "Desar canvis" : "Afegir periòdic"}</Button>
              <Button size="sm" variant="ghost" onClick={() => setShowForm(false)}>Cancel·lar</Button>
            </div>
          </div>
        </Card>
      )}

      {loading ? (
        <div className="space-y-8">{[1,2,3].map((i) => <div key={i} className="h-[60px] bg-surface border border-border rounded-card animate-pulse" />)}</div>
      ) : filtered.length === 0 ? (
        <p className="text-[13px] text-text-tertiary italic text-center py-16">
          {periodics.length === 0 ? "Cap periòdic configurat. Executa el seed per importar-los tots." : "Cap coincidència."}
        </p>
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => {
            const sc = STATUS_CONFIG[p.status];
            const StatusIcon = sc.icon;
            return (
              <div key={p.id} className={`border rounded-card px-12 py-8 flex items-center gap-12 ${p.actiu ? "bg-white border-border" : "bg-surface border-border opacity-60"}`}>
                <StatusIcon size={14} className={`flex-shrink-0 ${sc.color}`} aria-label={sc.label} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-8 min-w-0">
                    <p className="text-[13px] font-medium text-text-primary truncate">{p.nom}</p>
                    <span className="text-[10px] px-6 py-1 rounded-pill border border-border text-text-tertiary flex-shrink-0">{CATEGORIA_LABELS[p.categoria] || p.categoria}</span>
                    {!p.rssUrl && <span className="text-[10px] px-6 py-1 rounded-pill border border-amber-300 text-amber-600 bg-amber-50 flex-shrink-0">Sense RSS</span>}
                  </div>
                  <div className="flex items-center gap-8 mt-1">
                    <p className="text-[11px] text-text-tertiary truncate">{p.zona}</p>
                    {p.lastCheckAt && <p className="text-[11px] text-text-tertiary flex-shrink-0">Check: {new Date(p.lastCheckAt).toLocaleString("ca-CA", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</p>}
                    <p className="text-[11px] text-text-tertiary flex-shrink-0">{p._count.noticies} notícies</p>
                  </div>
                  {p.status === "ERROR" && p.errorMsg && <p className="text-[11px] text-red-500 mt-1 truncate">{p.errorMsg}</p>}
                </div>
                <div className="flex items-center gap-6 flex-shrink-0">
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="text-text-tertiary hover:text-text-primary" title="Obrir web"><ExternalLink size={13} /></a>
                  <button onClick={() => openEdit(p)} className="text-text-tertiary hover:text-text-primary" title="Editar"><Pencil size={13} /></button>
                  <button onClick={() => toggleActiu(p)} className={`flex items-center px-6 py-3 rounded-small border transition-colors ${p.actiu ? "border-border text-text-tertiary hover:text-amber-600" : "border-green-300 text-green-600"}`} title={p.actiu ? "Ocultar" : "Activar"}>
                    {p.actiu ? <EyeOff size={11} /> : <Eye size={11} />}
                  </button>
                  {deletingId === p.id ? (
                    <div className="flex items-center gap-4">
                      <button onClick={() => deletePeriodicConfirm(p.id)} className="text-[11px] text-red-500 font-medium px-6 py-3 border border-red-200 rounded-small">Confirmar</button>
                      <button onClick={() => setDeletingId(null)} className="text-[11px] text-text-tertiary px-4">No</button>
                    </div>
                  ) : (
                    <button onClick={() => setDeletingId(p.id)} className="text-text-tertiary hover:text-red-500 transition-colors" title="Eliminar"><Trash2 size={13} /></button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

