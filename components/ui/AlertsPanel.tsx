"use client";

import { useState, useEffect, useCallback } from "react";
import { Bell, Plus, Trash2, ToggleLeft, ToggleRight, ChevronDown, ChevronUp, Users, Calendar, Repeat, Eye } from "lucide-react";

// ─── Tipus ────────────────────────────────────────────────────────────────────

type AlertColor = "YELLOW" | "GREEN" | "RED" | "BLUE";
type AlertType = "BANNER" | "MODAL" | "TOAST";
type AlertTarget = "ALL" | "SPECIFIC";
type AlertFrequency = "ONCE" | "ALWAYS" | "SCHEDULED";

interface AlertRecord {
  id: string;
  title: string;
  message: string;
  color: AlertColor;
  type: AlertType;
  target: AlertTarget;
  targetUsers: string[];
  frequency: AlertFrequency;
  showFrom: string | null;
  showUntil: string | null;
  active: boolean;
  createdBy: string;
  createdAt: string;
  _count?: { dismissals: number };
}

interface UserOption { id: string; name: string; email: string; }

// ─── Constants ────────────────────────────────────────────────────────────────

const COLOR_LABELS: Record<AlertColor, string> = { YELLOW: "Groc", GREEN: "Verd", RED: "Vermell", BLUE: "Blau" };
const TYPE_LABELS: Record<AlertType, string> = { BANNER: "Banner", MODAL: "Modal", TOAST: "Toast (notificació)" };
const TARGET_LABELS: Record<AlertTarget, string> = { ALL: "Tots els usuaris", SPECIFIC: "Usuaris específics" };
const FREQ_LABELS: Record<AlertFrequency, string> = { ONCE: "Un cop (es descarta)", ALWAYS: "Sempre (cada vegada)", SCHEDULED: "Programada (per dates)" };

const COLOR_STYLES: Record<AlertColor, string> = {
  YELLOW: "bg-yellow-100 border-yellow-300 text-yellow-800",
  GREEN:  "bg-green-100  border-green-300  text-green-800",
  RED:    "bg-red-100    border-red-300    text-red-800",
  BLUE:   "bg-blue-100   border-blue-300   text-blue-800",
};

const COLOR_DOT: Record<AlertColor, string> = {
  YELLOW: "bg-yellow-400",
  GREEN:  "bg-green-500",
  RED:    "bg-red-500",
  BLUE:   "bg-blue-500",
};

// ─── Formulari ────────────────────────────────────────────────────────────────

interface FormState {
  title: string; message: string;
  color: AlertColor; type: AlertType; target: AlertTarget;
  targetUsers: string[]; frequency: AlertFrequency;
  showFrom: string; showUntil: string; active: boolean;
}

const EMPTY_FORM: FormState = {
  title: "", message: "", color: "YELLOW", type: "BANNER", target: "ALL",
  targetUsers: [], frequency: "ONCE", showFrom: "", showUntil: "", active: true,
};

function AlertForm({ users, onCreated, onCancel }: {
  users: UserOption[];
  onCreated: (a: AlertRecord) => void;
  onCancel: () => void;
}) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  function set<K extends keyof FormState>(key: K, val: FormState[K]) {
    setForm((f) => ({ ...f, [key]: val }));
  }

  function toggleUser(id: string) {
    set("targetUsers", form.targetUsers.includes(id)
      ? form.targetUsers.filter((u) => u !== id)
      : [...form.targetUsers, id]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!form.title.trim() || !form.message.trim()) { setErr("Títol i missatge obligatoris"); return; }
    if (form.target === "SPECIFIC" && form.targetUsers.length === 0) { setErr("Selecciona almenys un usuari"); return; }
    setSaving(true);
    try {
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          showFrom: form.showFrom || null,
          showUntil: form.showUntil || null,
        }),
      });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `Error ${res.status}`); }
      const created = await res.json();
      onCreated(created);
      setForm(EMPTY_FORM);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  const inputCls = "w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary transition-colors";
  const selectCls = `${inputCls} cursor-pointer`;
  const labelCls = "text-[11px] font-semibold text-text-tertiary uppercase tracking-wide";

  return (
    <form onSubmit={handleSubmit} className="bg-surface border border-border rounded-card p-20 space-y-16">
      <p className="text-[13px] font-semibold text-text-primary flex items-center gap-8">
        <Bell size={14} className="text-brand" /> Nova alerta
      </p>

      {err && <p className="text-[12px] text-red-500 bg-red-50 border border-red-100 rounded-small px-10 py-6">{err}</p>}

      {/* Títol + Missatge */}
      <div className="space-y-8">
        <div>
          <label className={labelCls}>Títol</label>
          <input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Títol de l'alerta" className={inputCls + " mt-4"} maxLength={100} required />
        </div>
        <div>
          <label className={labelCls}>Missatge</label>
          <textarea value={form.message} onChange={(e) => set("message", e.target.value)} placeholder="Text de l'alerta..." rows={3} className={inputCls + " mt-4 resize-none"} maxLength={500} required />
        </div>
      </div>

      {/* Color + Tipus */}
      <div className="grid grid-cols-2 gap-12">
        <div>
          <label className={labelCls}>Color</label>
          <select value={form.color} onChange={(e) => set("color", e.target.value as AlertColor)} className={selectCls + " mt-4"}>
            {(Object.keys(COLOR_LABELS) as AlertColor[]).map((c) => (
              <option key={c} value={c}>{COLOR_LABELS[c]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Tipus de visualització</label>
          <select value={form.type} onChange={(e) => set("type", e.target.value as AlertType)} className={selectCls + " mt-4"}>
            {(Object.keys(TYPE_LABELS) as AlertType[]).map((t) => (
              <option key={t} value={t}>{TYPE_LABELS[t]}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Destinataris */}
      <div className="space-y-8">
        <div>
          <label className={labelCls}>Destinataris</label>
          <select value={form.target} onChange={(e) => set("target", e.target.value as AlertTarget)} className={selectCls + " mt-4"}>
            {(Object.keys(TARGET_LABELS) as AlertTarget[]).map((t) => (
              <option key={t} value={t}>{TARGET_LABELS[t]}</option>
            ))}
          </select>
        </div>
        {form.target === "SPECIFIC" && (
          <div className="space-y-6">
            <label className={labelCls}>Selecciona usuaris</label>
            <div className="space-y-4 max-h-[160px] overflow-y-auto border border-border rounded-small p-8">
              {users.map((u) => (
                <label key={u.id} className="flex items-center gap-8 cursor-pointer hover:bg-background rounded-small p-4 transition-colors">
                  <input type="checkbox" checked={form.targetUsers.includes(u.id)} onChange={() => toggleUser(u.id)} className="accent-brand" />
                  <span className="text-[12px] text-text-primary">{u.name}</span>
                  <span className="text-[11px] text-text-tertiary">{u.email}</span>
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Freqüència */}
      <div>
        <label className={labelCls}>Freqüència</label>
        <select value={form.frequency} onChange={(e) => set("frequency", e.target.value as AlertFrequency)} className={selectCls + " mt-4"}>
          {(Object.keys(FREQ_LABELS) as AlertFrequency[]).map((f) => (
            <option key={f} value={f}>{FREQ_LABELS[f]}</option>
          ))}
        </select>
      </div>

      {/* Dates (sempre visibles per SCHEDULED, opcionals per altres) */}
      <div className="grid grid-cols-2 gap-12">
        <div>
          <label className={labelCls}>Mostrar des de <span className="normal-case text-[10px] text-text-tertiary">(opcional)</span></label>
          <input type="datetime-local" value={form.showFrom} onChange={(e) => set("showFrom", e.target.value)} className={inputCls + " mt-4"} />
        </div>
        <div>
          <label className={labelCls}>Mostrar fins a <span className="normal-case text-[10px] text-text-tertiary">(opcional)</span></label>
          <input type="datetime-local" value={form.showUntil} onChange={(e) => set("showUntil", e.target.value)} className={inputCls + " mt-4"} />
        </div>
      </div>

      {/* Activa */}
      <label className="flex items-center gap-10 cursor-pointer">
        <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} className="accent-brand w-4 h-4" />
        <span className="text-[13px] text-text-primary">Activar immediatament</span>
      </label>

      <div className="flex gap-8 pt-4">
        <button type="submit" disabled={saving}
          className="px-16 py-8 bg-brand text-white text-[13px] font-medium rounded-small hover:bg-brand-hover transition-colors disabled:opacity-50">
          {saving ? "Creant..." : "Crear alerta"}
        </button>
        <button type="button" onClick={onCancel}
          className="px-16 py-8 text-[13px] text-text-secondary border border-border rounded-small hover:text-text-primary transition-colors">
          Cancel·lar
        </button>
      </div>
    </form>
  );
}

// ─── Card d'una alerta ────────────────────────────────────────────────────────

function AlertCard({ alert, users, onUpdated, onDeleted }: {
  alert: AlertRecord;
  users: UserOption[];
  onUpdated: (a: AlertRecord) => void;
  onDeleted: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function toggleActive() {
    setToggling(true);
    try {
      const res = await fetch(`/api/alerts/${alert.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !alert.active }),
      });
      if (res.ok) onUpdated(await res.json());
    } finally { setToggling(false); }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/alerts/${alert.id}`, { method: "DELETE" });
      if (res.ok) onDeleted(alert.id);
    } finally { setDeleting(false); }
  }

  const targetNames = alert.targetUsers
    .map((id) => users.find((u) => u.id === id)?.name || id)
    .join(", ");

  const now = new Date();
  const isScheduled = alert.showFrom || alert.showUntil;
  const isExpired = alert.showUntil && new Date(alert.showUntil) < now;
  const notStarted = alert.showFrom && new Date(alert.showFrom) > now;

  return (
    <div className={`border rounded-card overflow-hidden transition-opacity ${!alert.active ? "opacity-60" : ""} ${COLOR_STYLES[alert.color]}`}>
      <div className="px-16 py-12 flex items-center gap-12">
        <span className={`w-8 h-8 rounded-full shrink-0 ${COLOR_DOT[alert.color]}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-8 flex-wrap">
            <span className="text-[13px] font-semibold truncate">{alert.title}</span>
            <span className="text-[10px] font-semibold px-6 py-1 rounded-pill bg-white/60 border border-current/20">
              {TYPE_LABELS[alert.type]}
            </span>
            {!alert.active && <span className="text-[10px] font-semibold px-6 py-1 rounded-pill bg-white/60">Inactiva</span>}
            {isExpired && <span className="text-[10px] font-semibold px-6 py-1 rounded-pill bg-white/60">Caducada</span>}
            {notStarted && <span className="text-[10px] font-semibold px-6 py-1 rounded-pill bg-white/60">Programada</span>}
          </div>
          <p className="text-[11px] opacity-70 truncate mt-1">{alert.message}</p>
        </div>
        <div className="flex items-center gap-6 shrink-0">
          {typeof alert._count?.dismissals === "number" && (
            <span className="text-[11px] opacity-60 flex items-center gap-3">
              <Eye size={11} /> {alert._count.dismissals}
            </span>
          )}
          <button onClick={toggleActive} disabled={toggling} title={alert.active ? "Desactivar" : "Activar"}
            className="p-4 hover:opacity-80 transition-opacity">
            {alert.active ? <ToggleRight size={20} /> : <ToggleLeft size={20} className="opacity-50" />}
          </button>
          <button onClick={() => setExpanded((v) => !v)} className="p-4 hover:opacity-80 transition-opacity">
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-16 pb-16 pt-4 border-t border-current/10 space-y-10 bg-white/30">
          <div className="grid grid-cols-2 gap-8 text-[12px]">
            <div className="flex items-center gap-6 opacity-80">
              <Users size={12} />
              {alert.target === "ALL" ? "Tots els usuaris" : `Específics: ${targetNames || "cap"}`}
            </div>
            <div className="flex items-center gap-6 opacity-80">
              <Repeat size={12} />
              {FREQ_LABELS[alert.frequency]}
            </div>
            {isScheduled && (
              <div className="flex items-center gap-6 opacity-80 col-span-2">
                <Calendar size={12} />
                {alert.showFrom && <>Des de: {new Date(alert.showFrom).toLocaleString("ca-ES")}</>}
                {alert.showFrom && alert.showUntil && " · "}
                {alert.showUntil && <>Fins: {new Date(alert.showUntil).toLocaleString("ca-ES")}</>}
              </div>
            )}
          </div>
          <div className="flex items-center gap-8 pt-4">
            {confirmDel ? (
              <>
                <button onClick={handleDelete} disabled={deleting}
                  className="text-[12px] text-red-700 font-medium px-10 py-5 rounded-small border border-red-300 bg-white/50 hover:bg-white/80 transition-colors">
                  Confirmar eliminació
                </button>
                <button onClick={() => setConfirmDel(false)}
                  className="text-[12px] opacity-60 px-10 py-5">
                  Cancel·lar
                </button>
              </>
            ) : (
              <button onClick={() => setConfirmDel(true)}
                className="flex items-center gap-6 text-[12px] px-10 py-5 rounded-small border border-current/20 bg-white/40 hover:bg-white/70 transition-colors">
                <Trash2 size={12} /> Eliminar
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Panel principal ──────────────────────────────────────────────────────────

export function AlertsPanel({ users }: { users: UserOption[] }) {
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/alerts?all=1");
      if (res.ok) setAlerts(await res.json());
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  function handleCreated(a: AlertRecord) {
    setAlerts((prev) => [a, ...prev]);
    setShowForm(false);
  }

  function handleUpdated(a: AlertRecord) {
    setAlerts((prev) => prev.map((x) => x.id === a.id ? a : x));
  }

  function handleDeleted(id: string) {
    setAlerts((prev) => prev.filter((x) => x.id !== id));
  }

  const active = alerts.filter((a) => a.active);
  const inactive = alerts.filter((a) => !a.active);

  return (
    <div className="space-y-20">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase font-semibold text-text-tertiary tracking-wide">
            {alerts.length} alerta{alerts.length !== 1 ? "s" : ""} · {active.length} activa{active.length !== 1 ? "s" : ""}
          </p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="flex items-center gap-6 px-14 py-8 bg-brand text-white text-[13px] font-medium rounded-small hover:bg-brand-hover transition-colors"
        >
          <Plus size={14} /> Nova alerta
        </button>
      </div>

      {showForm && (
        <AlertForm users={users} onCreated={handleCreated} onCancel={() => setShowForm(false)} />
      )}

      {loading ? (
        <div className="space-y-8">
          {[1, 2].map((i) => <div key={i} className="h-[56px] bg-surface border border-border rounded-card animate-pulse" />)}
        </div>
      ) : alerts.length === 0 ? (
        <div className="text-center py-32 text-[13px] text-text-tertiary">
          <Bell size={24} className="mx-auto mb-8 opacity-30" />
          Cap alerta creada
        </div>
      ) : (
        <div className="space-y-12">
          {active.length > 0 && (
            <div className="space-y-8">
              <p className="text-[11px] uppercase font-semibold text-text-tertiary tracking-wide">Actives</p>
              {active.map((a) => (
                <AlertCard key={a.id} alert={a} users={users} onUpdated={handleUpdated} onDeleted={handleDeleted} />
              ))}
            </div>
          )}
          {inactive.length > 0 && (
            <div className="space-y-8">
              <p className="text-[11px] uppercase font-semibold text-text-tertiary tracking-wide">Inactives / Arxivades</p>
              {inactive.map((a) => (
                <AlertCard key={a.id} alert={a} users={users} onUpdated={handleUpdated} onDeleted={handleDeleted} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
