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
} from "@/lib/parlament-espai-tauler";
import { ActionButton, Avatar, Field, IconButton, MembresPicker, Modal, Popover, controlCls, labelCls, textareaCls } from "./ui";

function Footer({ onCancel, busy, label, disabled, success }: { onCancel: () => void; busy?: boolean; label: string; disabled?: boolean; success?: boolean }) {
  return (
    <div className="flex justify-end gap-8 pt-16 mt-4 border-t border-border">
      <ActionButton variant="ghost" onClick={onCancel}>Cancel·la</ActionButton>
      <ActionButton type="submit" variant={success ? "success" : "primary"} loading={busy} disabled={disabled}>
        {busy ? "Desant..." : label}
      </ActionButton>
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
        <Field label="Nom">
          <input className={controlCls} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="p. ex. Sprint 4 — Pressupostos" maxLength={120} />
        </Field>
        <Field label="Objectiu del sprint">
          <textarea className={textareaCls} rows={3} value={objectiu} onChange={(e) => setObjectiu(e.target.value)} placeholder="Què volem aconseguir en aquest sprint?" maxLength={1000} />
        </Field>
        <div className="grid grid-cols-2 gap-12">
          <Field label="Inici">
            <input type="date" className={controlCls} value={inici} onChange={(e) => { setInici(e.target.value); if (!fi && e.target.value) setFi(mesDies(e.target.value, 14)); }} required={mode === "iniciar"} />
          </Field>
          <Field label="Fi">
            <input type="date" className={`${controlCls} ${invalid ? "!border-rose-300 focus:!ring-rose-100" : ""}`} value={fi} onChange={(e) => setFi(e.target.value)} required={mode === "iniciar"} aria-invalid={invalid} />
          </Field>
        </div>
        {inici && (
          <div className="flex flex-wrap items-center gap-6">
            <span className="text-[11px] text-text-secondary mr-2">Durada:</span>
            {[7, 14, 21].map((d) => {
              const on = fi === mesDies(inici, d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setFi(mesDies(inici, d))}
                  className={`text-[11px] font-semibold px-10 py-4 rounded-pill border transition-colors ${on ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:border-slate-300 hover:text-text-primary"}`}
                >
                  {d / 7} {d === 7 ? "setmana" : "setmanes"}
                </button>
              );
            })}
          </div>
        )}
        {invalid && <p className="text-[12px] text-rose-600" role="alert">La data de fi ha de ser posterior a la d&apos;inici.</p>}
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
          <span className="w-[44px] h-[44px] rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm"><Trophy size={20} /></span>
          <div className="flex-1 text-[13px] text-text-secondary">
            <p><span className="text-[20px] font-bold text-text-primary tabular-nums">{stats.fetes}</span> de {stats.total} targetes completades</p>
            {stats.punts > 0 && <p className="tabular-nums">{stats.puntsFets} de {stats.punts} punts</p>}
          </div>
          <span className="text-[18px] font-bold text-emerald-700 tabular-nums">{Math.round(stats.progres * 100)}%</span>
        </div>
        {pendents > 0 ? (
          <Field label={`${pendents} ${pendents === 1 ? "targeta pendent" : "targetes pendents"}: on van?`}>
            <select className={controlCls} value={dest} onChange={(e) => setDest(e.target.value)}>
              <option value="backlog">Al backlog</option>
              {sprintsPlanificats.map((s) => <option key={s.id} value={s.id}>Al sprint «{s.nom}»</option>)}
            </select>
          </Field>
        ) : (
          <p className="flex items-center gap-6 text-[13px] text-emerald-700"><CheckCircle2 size={15} /> Totes les targetes estan completades. Bona feina!</p>
        )}
        <Footer onCancel={onClose} busy={busy} label="Tancar sprint" success />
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
            <div key={c.id ?? `nova-${i}`} className="flex flex-wrap sm:flex-nowrap items-center gap-8 p-8 rounded-card border border-border bg-surface hover:border-slate-300 transition-colors">
              <div className="flex flex-col">
                <IconButton label={`Pujar ${c.nom || "la columna"}`} size={18} onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp size={12} /></IconButton>
                <IconButton label={`Baixar ${c.nom || "la columna"}`} size={18} onClick={() => move(i, 1)} disabled={i === cols.length - 1}><ArrowDown size={12} /></IconButton>
              </div>
              <Popover
                width={176}
                trigger={(_o, toggle) => (
                  <button type="button" onClick={toggle} className={`w-[26px] h-[26px] rounded-full ${cc.dot} ring-2 ring-offset-2 ring-transparent hover:ring-slate-200 shrink-0 transition-shadow`} aria-label={`Color de ${c.nom || "la columna"}: ${c.color}`} />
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
              <input className={`${controlCls} flex-1 min-w-[140px] h-[34px]`} value={c.nom} onChange={(e) => upd(i, { nom: e.target.value })} maxLength={40} placeholder="Nom de la columna" aria-label="Nom de la columna" />
              <label className="flex items-center gap-4 text-[11px] font-semibold text-text-secondary whitespace-nowrap" title="Límit de targetes en curs (WIP)">
                WIP
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={c.limitWip ?? ""}
                  onChange={(e) => upd(i, { limitWip: e.target.value ? Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)) : null })}
                  className={`${controlCls} !w-[56px] h-[34px] !px-8 text-[12px]`}
                  placeholder="∞"
                />
              </label>
              <button
                type="button"
                onClick={() => upd(i, { finalitza: !c.finalitza })}
                aria-pressed={c.finalitza}
                className={`flex items-center gap-4 h-[34px] text-[11px] font-semibold px-10 rounded-small border whitespace-nowrap transition-colors ${c.finalitza ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "text-text-secondary border-border hover:border-slate-300 hover:text-text-primary"}`}
                title="Les targetes d'aquesta columna compten com a completades"
              >
                <CheckCircle2 size={12} /> Final
              </button>
              <IconButton
                label={c.count > 0 ? "Té targetes: mou-les abans d'eliminar la columna" : "Eliminar columna"}
                tone="danger"
                onClick={() => setCols((cs) => cs.filter((_, k) => k !== i))}
                disabled={c.count > 0 || cols.length <= 1}
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          );
        })}
        {cols.length < 12 && (
          <button
            type="button"
            onClick={() => setCols((cs) => [...cs, { nom: "", color: COLUMNA_COLORS[cs.length % COLUMNA_COLORS.length], limitWip: null, finalitza: false, count: 0 }])}
            className="w-full flex items-center justify-center gap-6 py-10 rounded-card border-2 border-dashed border-slate-200 text-[12px] font-semibold text-text-secondary hover:text-brand hover:border-brand/40 hover:bg-brand-light/40 transition-colors"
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
        <input autoFocus className={`${controlCls} h-[42px] text-[15px] font-semibold`} value={d.titol} onChange={(e) => set({ titol: e.target.value })} placeholder="Títol de la targeta" aria-label="Títol de la targeta" maxLength={200} />
        <textarea className={textareaCls} rows={4} value={d.descripcio ?? ""} onChange={(e) => set({ descripcio: e.target.value || null })} placeholder="Descripció (opcional)" aria-label="Descripció" />

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-12">
          <Field label="Tipus">
            <select className={controlCls} value={d.tipus} onChange={(e) => set({ tipus: e.target.value })}>
              {TIPUS.map((t) => <option key={t} value={t}>{TIPUS_META[t].label}</option>)}
            </select>
          </Field>
          <Field label="Prioritat">
            <select className={controlCls} value={d.prioritat} onChange={(e) => set({ prioritat: e.target.value })}>
              {PRIORITATS.map((p) => <option key={p} value={p}>{PRIORITAT_META[p].label}</option>)}
            </select>
          </Field>
          <Field label="Punts">
            <select className={controlCls} value={d.punts ?? ""} onChange={(e) => set({ punts: e.target.value ? parseInt(e.target.value, 10) : null })}>
              <option value="">—</option>
              {[1, 2, 3, 5, 8, 13, 21].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </Field>
          <Field label="Sprint">
            <select className={controlCls} value={d.sprintId ?? ""} onChange={(e) => set({ sprintId: e.target.value || null })}>
              <option value="">Backlog</option>
              {sprints.map((s) => <option key={s.id} value={s.id}>{s.nom}{s.estat === "ACTIU" ? " (actiu)" : ""}</option>)}
            </select>
          </Field>
          <Field label="Estat">
            <select className={controlCls} value={d.columnaId} onChange={(e) => set({ columnaId: e.target.value })}>
              {columnes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </Field>
          <Field label="Data límit">
            <input type="date" className={controlCls} value={d.dataLimit ?? ""} onChange={(e) => set({ dataLimit: e.target.value || null })} />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <div>
            <span className={labelCls}>Assignada a</span>
            <Popover
              block
              width={260}
              trigger={(_o, toggle) => (
                <button type="button" onClick={toggle} aria-label="Assignada a" className={`${controlCls} flex items-center gap-4 text-left`}>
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
          <Field label="Etiquetes" hint="Separades per comes">
            <input className={controlCls} value={etiquetes} onChange={(e) => setEtiquetes(e.target.value)} placeholder="urbanisme, ple, premsa" />
          </Field>
        </div>

        <Footer onCancel={onClose} busy={busy} label="Crear targeta" disabled={!d.titol.trim()} />
      </form>
    </Modal>
  );
}
