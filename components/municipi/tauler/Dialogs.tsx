"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, Plus, Trash2, Trophy } from "lucide-react";
import {
  COLUMNA_COLORS,
  PRIORITATS,
  PRIORITAT_META,
  TIPUS,
  TIPUS_META,
  colorClasses,
  sprintStats,
  type ColumnaDTO,
  type MembreTauler,
  type SprintDTO,
  type TascaDTO,
} from "@/lib/municipi-tauler";
import { Avatar, MembresPicker, Modal, Popover } from "./ui";

const inputCls =
  "w-full px-10 py-8 bg-surface border border-border rounded-small text-[13px] text-text-primary outline-none focus:border-brand/40 focus:ring-2 focus:ring-brand/10";
const labelCls = "block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-tertiary mb-4";

function Footer({ onCancel, busy, label, disabled, danger }: { onCancel: () => void; busy?: boolean; label: string; disabled?: boolean; danger?: boolean }) {
  return (
    <div className="flex justify-end gap-8 pt-16 mt-4 border-t border-border">
      <button type="button" onClick={onCancel} className="px-12 py-7 rounded-small text-[13px] text-text-secondary hover:bg-background">Cancel·la</button>
      <button
        type="submit"
        disabled={busy || disabled}
        className={`px-14 py-7 rounded-small text-[13px] font-semibold text-white disabled:opacity-50 ${danger ? "bg-emerald-600 hover:bg-emerald-700" : "bg-brand hover:bg-brand-hover"}`}
      >
        {busy ? "Desant..." : label}
      </button>
    </div>
  );
}

// ─── Sprint (crear / editar / iniciar) ───────────────────────────────────────

const avui = () => new Date().toISOString().slice(0, 10);
const mesDies = (d: string, n: number) => new Date(new Date(d).getTime() + n * 86_400_000).toISOString().slice(0, 10);

export function SprintDialog({
  open, sprint, mode, onClose, onSubmit, busy,
}: {
  open: boolean;
  sprint: SprintDTO | null;
  mode: "crear" | "editar" | "iniciar";
  onClose: () => void;
  onSubmit: (data: { nom: string; objectiu: string | null; dataInici: string | null; dataFi: string | null }) => void;
  busy: boolean;
}) {
  const [nom, setNom] = useState("");
  const [objectiu, setObjectiu] = useState("");
  const [inici, setInici] = useState("");
  const [fi, setFi] = useState("");

  useEffect(() => {
    if (!open) return;
    const i = sprint?.dataInici?.slice(0, 10) ?? (mode === "crear" ? "" : avui());
    setNom(sprint?.nom ?? "");
    setObjectiu(sprint?.objectiu ?? "");
    setInici(i);
    setFi(sprint?.dataFi?.slice(0, 10) ?? (i ? mesDies(i, 14) : ""));
  }, [open, sprint, mode]);

  const titles = { crear: "Planifica un sprint", editar: "Edita el sprint", iniciar: `Inicia ${sprint?.nom ?? "el sprint"}` };
  const invalid = !!inici && !!fi && fi < inici;

  return (
    <Modal open={open} onClose={onClose} title={titles[mode]} subtitle={mode === "iniciar" ? "Confirma l'objectiu i les dates. Les targetes del sprint passaran al tauler." : undefined}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (invalid) return;
          onSubmit({ nom: nom.trim(), objectiu: objectiu.trim() || null, dataInici: inici || null, dataFi: fi || null });
        }}
        className="space-y-14"
      >
        <div>
          <label className={labelCls}>Nom</label>
          <input className={inputCls} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="p. ex. Sprint 4 — Pressupostos" maxLength={120} />
        </div>
        <div>
          <label className={labelCls}>Objectiu del sprint</label>
          <textarea className={`${inputCls} resize-none`} rows={3} value={objectiu} onChange={(e) => setObjectiu(e.target.value)} placeholder="Què volem aconseguir en aquest sprint?" maxLength={1000} />
        </div>
        <div className="grid grid-cols-2 gap-12">
          <div>
            <label className={labelCls}>Inici</label>
            <input type="date" className={inputCls} value={inici} onChange={(e) => { setInici(e.target.value); if (!fi && e.target.value) setFi(mesDies(e.target.value, 14)); }} required={mode === "iniciar"} />
          </div>
          <div>
            <label className={labelCls}>Fi</label>
            <input type="date" className={inputCls} value={fi} onChange={(e) => setFi(e.target.value)} required={mode === "iniciar"} />
          </div>
        </div>
        {inici && (
          <div className="flex gap-6">
            {[7, 14, 21].map((d) => (
              <button key={d} type="button" onClick={() => setFi(mesDies(inici, d))} className="text-[11px] font-semibold px-8 py-4 rounded-pill bg-background text-text-secondary hover:bg-slate-200">
                {d / 7} {d === 7 ? "setmana" : "setmanes"}
              </button>
            ))}
          </div>
        )}
        {invalid && <p className="text-[12px] text-rose-600">La data de fi ha de ser posterior a la d&apos;inici.</p>}
        <Footer onCancel={onClose} busy={busy} label={mode === "iniciar" ? "Iniciar sprint" : mode === "crear" ? "Crear sprint" : "Desar"} disabled={invalid} />
      </form>
    </Modal>
  );
}

// ─── Tancar sprint ───────────────────────────────────────────────────────────

export function TancarSprintDialog({
  open, sprint, tasques, columnes, sprintsPlanificats, onClose, onSubmit, busy,
}: {
  open: boolean;
  sprint: SprintDTO | null;
  tasques: TascaDTO[];
  columnes: ColumnaDTO[];
  sprintsPlanificats: SprintDTO[];
  onClose: () => void;
  onSubmit: (destinacio: string) => void;
  busy: boolean;
}) {
  const [dest, setDest] = useState("backlog");
  useEffect(() => { if (open) setDest("backlog"); }, [open]);
  const finals = new Set(columnes.filter((c) => c.finalitza).map((c) => c.id));
  const items = tasques.filter((t) => t.sprintId === sprint?.id);
  const stats = sprintStats(items.map((t) => ({ punts: t.punts, completadaAt: t.completadaAt, finalitzada: finals.has(t.columnaId) })));
  const pendents = stats.total - stats.fetes;

  return (
    <Modal open={open} onClose={onClose} title={`Tanca ${sprint?.nom ?? "el sprint"}`} width={480}>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(dest); }} className="space-y-16">
        <div className="flex items-center gap-14 p-14 rounded-card bg-gradient-to-br from-emerald-50 to-white border border-emerald-100">
          <span className="w-[44px] h-[44px] rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0"><Trophy size={20} /></span>
          <div className="text-[13px] text-text-secondary">
            <p><span className="text-[20px] font-bold text-text-primary tabular-nums">{stats.fetes}</span> de {stats.total} targetes completades</p>
            {stats.punts > 0 && <p className="tabular-nums">{stats.puntsFets} de {stats.punts} punts</p>}
          </div>
        </div>
        {pendents > 0 ? (
          <div>
            <label className={labelCls}>{pendents} {pendents === 1 ? "targeta pendent" : "targetes pendents"}: on van?</label>
            <select className={inputCls} value={dest} onChange={(e) => setDest(e.target.value)}>
              <option value="backlog">Al backlog</option>
              {sprintsPlanificats.map((s) => <option key={s.id} value={s.id}>Al sprint «{s.nom}»</option>)}
            </select>
          </div>
        ) : (
          <p className="flex items-center gap-6 text-[13px] text-emerald-700"><CheckCircle2 size={15} /> Totes les targetes estan completades. Bona feina!</p>
        )}
        <Footer onCancel={onClose} busy={busy} label="Tancar sprint" danger />
      </form>
    </Modal>
  );
}

// ─── Columnes ────────────────────────────────────────────────────────────────

type ColEdit = { id?: string; nom: string; color: string; limitWip: number | null; finalitza: boolean; count: number };

export function ColumnesDialog({
  open, columnes, comptes, onClose, onSubmit, busy,
}: {
  open: boolean;
  columnes: ColumnaDTO[];
  comptes: Record<string, number>;
  onClose: () => void;
  onSubmit: (cols: ColEdit[]) => void;
  busy: boolean;
}) {
  const [cols, setCols] = useState<ColEdit[]>([]);
  useEffect(() => {
    if (open) setCols(columnes.map((c) => ({ id: c.id, nom: c.nom, color: c.color, limitWip: c.limitWip, finalitza: c.finalitza, count: comptes[c.id] ?? 0 })));
  }, [open, columnes, comptes]);

  const upd = (i: number, patch: Partial<ColEdit>) => setCols((cs) => cs.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  const move = (i: number, d: -1 | 1) =>
    setCols((cs) => {
      const j = i + d;
      if (j < 0 || j >= cs.length) return cs;
      const n = [...cs];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const valid = cols.length > 0 && cols.every((c) => c.nom.trim()) && cols.some((c) => !c.finalitza);

  return (
    <Modal open={open} onClose={onClose} title="Columnes del tauler" subtitle="Defineix els estats pels quals passen les targetes. Les columnes finals marquen la feina com a completada." width={620}>
      <form onSubmit={(e) => { e.preventDefault(); if (valid) onSubmit(cols); }} className="space-y-8">
        {cols.map((c, i) => {
          const cc = colorClasses(c.color);
          return (
            <div key={c.id ?? `nova-${i}`} className="flex items-center gap-8 p-8 rounded-card border border-border bg-surface">
              <div className="flex flex-col">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="p-2 text-text-tertiary hover:text-text-primary disabled:opacity-30" aria-label="Pujar"><ArrowUp size={12} /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === cols.length - 1} className="p-2 text-text-tertiary hover:text-text-primary disabled:opacity-30" aria-label="Baixar"><ArrowDown size={12} /></button>
              </div>
              <Popover
                width={176}
                trigger={(_o, toggle) => (
                  <button type="button" onClick={toggle} className={`w-[26px] h-[26px] rounded-full ${cc.dot} ring-2 ring-offset-2 ring-transparent hover:ring-slate-200 shrink-0`} aria-label="Color" />
                )}
              >
                {(close) => (
                  <div className="grid grid-cols-4 gap-8 p-4">
                    {COLUMNA_COLORS.map((k) => (
                      <button key={k} type="button" onClick={() => { upd(i, { color: k }); close(); }} className={`w-[28px] h-[28px] rounded-full ${colorClasses(k).dot} ${c.color === k ? "ring-2 ring-offset-2 ring-text-primary" : ""}`} aria-label={k} />
                    ))}
                  </div>
                )}
              </Popover>
              <input className={`${inputCls} flex-1`} value={c.nom} onChange={(e) => upd(i, { nom: e.target.value })} maxLength={40} placeholder="Nom de la columna" />
              <label className="flex items-center gap-4 text-[11px] text-text-tertiary whitespace-nowrap" title="Límit de targetes en curs (WIP)">
                WIP
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={c.limitWip ?? ""}
                  onChange={(e) => upd(i, { limitWip: e.target.value ? Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)) : null })}
                  className="w-[52px] px-6 py-6 bg-surface border border-border rounded-small text-[12px] outline-none"
                  placeholder="∞"
                />
              </label>
              <button
                type="button"
                onClick={() => upd(i, { finalitza: !c.finalitza })}
                className={`flex items-center gap-4 text-[11px] font-semibold px-8 py-6 rounded-small border whitespace-nowrap ${c.finalitza ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "text-text-tertiary border-border hover:text-text-primary"}`}
                title="Les targetes d'aquesta columna compten com a completades"
              >
                <CheckCircle2 size={12} /> Final
              </button>
              <button
                type="button"
                onClick={() => setCols((cs) => cs.filter((_, k) => k !== i))}
                disabled={c.count > 0 || cols.length <= 1}
                title={c.count > 0 ? "Té targetes: mou-les abans" : "Eliminar columna"}
                className="p-4 text-text-tertiary hover:text-rose-600 disabled:opacity-30 disabled:hover:text-text-tertiary"
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
        {cols.length < 12 && (
          <button
            type="button"
            onClick={() => setCols((cs) => [...cs, { nom: "", color: COLUMNA_COLORS[cs.length % COLUMNA_COLORS.length], limitWip: null, finalitza: false, count: 0 }])}
            className="w-full flex items-center justify-center gap-6 py-8 rounded-card border-2 border-dashed border-slate-200 text-[12px] font-semibold text-text-tertiary hover:text-brand hover:border-brand/40"
          >
            <Plus size={14} /> Afegeix una columna
          </button>
        )}
        {!cols.some((c) => !c.finalitza) && <p className="text-[12px] text-rose-600">Cal almenys una columna que no sigui final.</p>}
        <Footer onCancel={onClose} busy={busy} label="Desar columnes" disabled={!valid} />
      </form>
    </Modal>
  );
}

// ─── Nova targeta (formulari complet) ────────────────────────────────────────

export interface NovaTascaData {
  titol: string;
  descripcio: string | null;
  tipus: string;
  prioritat: string;
  punts: number | null;
  dataLimit: string | null;
  assignats: string[];
  sprintId: string | null;
  columnaId: string;
  etiquetes: string[];
}

export function NovaTascaDialog({
  open, columnes, sprints, membres, defaultSprintId, onClose, onSubmit, busy,
}: {
  open: boolean;
  columnes: ColumnaDTO[];
  sprints: SprintDTO[];
  membres: MembreTauler[];
  defaultSprintId: string | null;
  onClose: () => void;
  onSubmit: (d: NovaTascaData) => void;
  busy: boolean;
}) {
  const buit = (): NovaTascaData => ({
    titol: "", descripcio: null, tipus: "TASCA", prioritat: "MITJANA", punts: null, dataLimit: null,
    assignats: [], sprintId: defaultSprintId, columnaId: columnes.find((c) => !c.finalitza)?.id ?? columnes[0]?.id ?? "", etiquetes: [],
  });
  const [d, setD] = useState<NovaTascaData>(buit);
  const [etiquetes, setEtiquetes] = useState("");
  useEffect(() => { if (open) { setD(buit()); setEtiquetes(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<NovaTascaData>) => setD((x) => ({ ...x, ...p }));

  return (
    <Modal open={open} onClose={onClose} title="Nova targeta" width={600}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!d.titol.trim()) return;
          onSubmit({ ...d, titol: d.titol.trim(), etiquetes: etiquetes.split(",").map((x) => x.trim()).filter(Boolean) });
        }}
        className="space-y-14"
      >
        <input autoFocus className={`${inputCls} text-[15px] font-semibold`} value={d.titol} onChange={(e) => set({ titol: e.target.value })} placeholder="Títol de la targeta" maxLength={200} />
        <textarea className={`${inputCls} resize-none`} rows={4} value={d.descripcio ?? ""} onChange={(e) => set({ descripcio: e.target.value || null })} placeholder="Descripció (opcional)" />

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-12">
          <div>
            <label className={labelCls}>Tipus</label>
            <select className={inputCls} value={d.tipus} onChange={(e) => set({ tipus: e.target.value })}>
              {TIPUS.map((t) => <option key={t} value={t}>{TIPUS_META[t].label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Prioritat</label>
            <select className={inputCls} value={d.prioritat} onChange={(e) => set({ prioritat: e.target.value })}>
              {PRIORITATS.map((p) => <option key={p} value={p}>{PRIORITAT_META[p].label}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Punts</label>
            <select className={inputCls} value={d.punts ?? ""} onChange={(e) => set({ punts: e.target.value ? parseInt(e.target.value, 10) : null })}>
              <option value="">—</option>
              {[1, 2, 3, 5, 8, 13, 21].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Sprint</label>
            <select className={inputCls} value={d.sprintId ?? ""} onChange={(e) => set({ sprintId: e.target.value || null })}>
              <option value="">Backlog</option>
              {sprints.map((s) => <option key={s.id} value={s.id}>{s.nom}{s.estat === "ACTIU" ? " (actiu)" : ""}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Estat</label>
            <select className={inputCls} value={d.columnaId} onChange={(e) => set({ columnaId: e.target.value })}>
              {columnes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Data límit</label>
            <input type="date" className={inputCls} value={d.dataLimit ?? ""} onChange={(e) => set({ dataLimit: e.target.value || null })} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <div>
            <label className={labelCls}>Assignada a</label>
            <Popover
              width={260}
              trigger={(_o, toggle) => (
                <button type="button" onClick={toggle} className={`${inputCls} flex items-center gap-4 flex-wrap min-h-[38px] text-left`}>
                  {d.assignats.length === 0 ? <span className="text-text-tertiary">Ningú</span> : membres.filter((m) => d.assignats.includes(m.id)).map((m) => <Avatar key={m.id} membre={m} size={22} ring={false} />)}
                </button>
              )}
            >
              {() => (
                <MembresPicker
                  membres={membres}
                  selected={d.assignats}
                  onToggle={(id) => set({ assignats: d.assignats.includes(id) ? d.assignats.filter((x) => x !== id) : [...d.assignats, id] })}
                />
              )}
            </Popover>
          </div>
          <div>
            <label className={labelCls}>Etiquetes</label>
            <input className={inputCls} value={etiquetes} onChange={(e) => setEtiquetes(e.target.value)} placeholder="urbanisme, ple, premsa" />
          </div>
        </div>

        <Footer onCancel={onClose} busy={busy} label="Crear targeta" disabled={!d.titol.trim()} />
      </form>
    </Modal>
  );
}
