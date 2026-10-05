"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Archive, ArrowRightLeft, CalendarRange, ChevronDown, ChevronRight, CircleCheck, Columns3, Flag, GripVertical, Inbox, Pencil, Play,
  Rocket, Trash2, UserPlus, X,
} from "lucide-react";
import {
  PRIORITATS,
  PRIORITAT_META,
  clauTasca,
  colorClasses,
  ordrePerIndex,
  sprintStats,
  type ColumnaDTO,
  type MembreTauler,
  type SprintDTO,
  type TascaDTO,
} from "@/lib/parlament-espai-tauler";
import type { AccioLot } from "./useTauler";
import { DRAG_MIME } from "./TascaCard";
import { QuickAdd } from "./KanbanBoard";
import { ActionButton, Avatar, AvatarStack, EmptyState, EtiquetaChip, IconButton, MenuItem, MenuLabel, Popover, PrioritatIcon, ProgressBar, PuntsPill, TipusIcon, formatDia } from "./ui";

interface Props {
  slug: string;
  columnes: ColumnaDTO[];
  sprints: SprintDTO[];
  tasques: TascaDTO[];
  canEdit: boolean;
  canSprints: boolean;
  membres: MembreTauler[];
  onBulk: (ids: string[], accio: AccioLot, onSuccess?: () => void) => void;
  bulkBusy: boolean;
  onOpen: (id: string) => void;
  onMove: (id: string, sprintId: string | null, ordre: number) => void;
  onQuickAdd: (sprintId: string | null, titol: string) => Promise<void>;
  onEditSprint: (s: SprintDTO) => void;
  onStartSprint: (s: SprintDTO) => void;
  onCloseSprint: (s: SprintDTO) => void;
  onDeleteSprint: (s: SprintDTO) => void;
  onNewSprint: () => void;
}

type Seccio = { id: string | null; sprint: SprintDTO | null };

function indexInsercio(list: HTMLElement, clientY: number, dragId: string | null): number {
  const rows = Array.from(list.querySelectorAll<HTMLElement>("[data-row-id]")).filter((el) => el.dataset.rowId !== dragId);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i].getBoundingClientRect();
    if (clientY < r.top + r.height / 2) return i;
  }
  return rows.length;
}

export function BacklogView(props: Props) {
  const { sprints, tasques, canEdit, canSprints, onNewSprint, columnes, membres, onBulk, bulkBusy } = props;
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ seccio: string; index: number } | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  /** Filtre de secció: null = totes, "backlog" o l'id d'un sprint */
  const [nomesSeccio, setNomesSeccio] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const totes: Seccio[] = [...sprints.map((s) => ({ id: s.id, sprint: s })), { id: null, sprint: null }];
  const seccions = nomesSeccio ? totes.filter((s) => (s.id ?? "backlog") === nomesSeccio) : totes;
  const hiHaActiu = sprints.some((s) => s.estat === "ACTIU");

  // La selecció només compta targetes que encara es veuen (filtres, eliminades...)
  const visibles = useMemo(() => new Set(tasques.map((t) => t.id)), [tasques]);
  const seleccionades = Array.from(sel).filter((id) => visibles.has(id));
  const toggleSel = (ids: string[], on: boolean) =>
    setSel((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const buida = () => setSel(new Set());

  return (
    <div className="space-y-12 max-w-5xl">
      {sprints.length > 0 && (
        <div className="flex flex-wrap items-center gap-4" role="group" aria-label="Filtra per sprint">
          {[{ key: null, nom: "Totes les seccions" }, ...sprints.map((s) => ({ key: s.id, nom: s.nom })), { key: "backlog", nom: "Backlog" }].map((o) => (
            <button
              key={o.key ?? "_"}
              type="button"
              onClick={() => setNomesSeccio(o.key)}
              aria-pressed={nomesSeccio === o.key}
              className={`text-[12px] font-medium px-10 py-4 rounded-pill border transition-colors ${
                nomesSeccio === o.key ? "bg-brand-light text-brand border-brand/30" : "bg-surface text-text-secondary border-border hover:border-slate-300 hover:text-text-primary"
              }`}
            >
              {o.nom}
            </button>
          ))}
        </div>
      )}
      {seccions.map((sec) => {
        const key = sec.id ?? "backlog";
        return (
          <SeccioBacklog
            key={key}
            {...props}
            seccio={sec}
            items={tasques.filter((t) => t.sprintId === sec.id)}
            collapsed={!!collapsed[key]}
            onToggle={() => setCollapsed((c) => ({ ...c, [key]: !c[key] }))}
            dragId={dragId}
            setDragId={setDragId}
            over={over?.seccio === key ? over.index : null}
            setOver={(i) => setOver(i === null ? null : { seccio: key, index: i })}
            hiHaActiu={hiHaActiu}
            sel={sel}
            onSel={toggleSel}
          />
        );
      })}
      <AnimatePresence>
      {canEdit && seleccionades.length > 0 && (
        <BarraLot
          n={seleccionades.length}
          sprints={sprints}
          columnes={columnes}
          membres={membres}
          busy={bulkBusy}
          onClear={buida}
          onAccio={(accio) => {
            if (accio.accio === "eliminar" && !window.confirm(`Eliminar definitivament ${seleccionades.length} ${seleccionades.length === 1 ? "targeta" : "targetes"}? No es pot desfer.`)) return;
            onBulk(seleccionades, accio, accio.accio === "eliminar" || accio.accio === "arxivar" ? buida : undefined);
          }}
        />
      )}
      </AnimatePresence>
      {canSprints && (
        <button
          type="button"
          onClick={onNewSprint}
          className="w-full flex items-center justify-center gap-8 py-12 rounded-[14px] border-2 border-dashed border-slate-200 text-[13px] font-semibold text-text-secondary hover:text-brand hover:border-brand/40 hover:bg-brand-light/40 transition-colors"
        >
          <Rocket size={15} /> Planifica un sprint nou
        </button>
      )}
      {!canEdit && <p className="text-[12px] text-text-secondary">Tens accés de lectura al tauler.</p>}
    </div>
  );
}

function SeccioBacklog({
  slug, columnes, sprints, canEdit, canSprints, onOpen, onMove, onQuickAdd,
  onEditSprint, onStartSprint, onCloseSprint, onDeleteSprint,
  seccio, items, collapsed, onToggle, dragId, setDragId, over, setOver, hiHaActiu, sel, onSel,
}: Props & {
  sel: Set<string>;
  onSel: (ids: string[], on: boolean) => void;
  seccio: Seccio;
  items: TascaDTO[];
  collapsed: boolean;
  onToggle: () => void;
  dragId: string | null;
  setDragId: (id: string | null) => void;
  over: number | null;
  setOver: (i: number | null) => void;
  hiHaActiu: boolean;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  // Només es retalla el contingut mentre s'anima el plegat: així els menús de les files no queden tallats
  const [animant, setAnimant] = useState(false);
  const s = seccio.sprint;
  const finals = new Set(columnes.filter((c) => c.finalitza).map((c) => c.id));
  const stats = sprintStats(items.map((t) => ({ punts: t.punts, completadaAt: t.completadaAt, finalitzada: finals.has(t.columnaId) })));
  const actiu = s?.estat === "ACTIU";

  function drop(e: React.DragEvent) {
    e.preventDefault();
    const id = e.dataTransfer.getData(DRAG_MIME) || dragId;
    const index = over ?? items.length;
    setOver(null);
    setDragId(null);
    if (!id) return;
    const ordres = items.filter((t) => t.id !== id).map((t) => t.ordre);
    onMove(id, seccio.id, ordrePerIndex(ordres, index));
  }

  return (
    <section
      className={`rounded-[14px] border bg-surface shadow-card transition-shadow ${
        over !== null ? "ring-2 ring-brand/30 border-transparent" : actiu ? "border-brand/30" : "border-border"
      }`}
      onDragOver={(e) => {
        if (!canEdit || !e.dataTransfer.types.includes(DRAG_MIME)) return;
        e.preventDefault();
        const i = listRef.current && !collapsed ? indexInsercio(listRef.current, e.clientY, dragId) : items.length;
        if (over !== i) setOver(i);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
      onDrop={(e) => canEdit && drop(e)}
    >
      {/* Capçalera */}
      <header className={`flex flex-wrap items-center gap-x-12 gap-y-6 px-14 py-10 ${collapsed ? "rounded-[13px]" : "rounded-t-[13px]"} ${actiu ? "bg-gradient-to-r from-brand-light to-white" : "bg-slate-50/70"} ${collapsed ? "" : "border-b border-border"}`}>
        <div className="flex items-center gap-10 min-w-[240px] flex-1">
        {canEdit && items.length > 0 && (
          <input
            type="checkbox"
            className="w-[15px] h-[15px] accent-brand cursor-pointer"
            aria-label={`Selecciona totes les targetes de ${s ? s.nom : "el backlog"}`}
            checked={items.every((t) => sel.has(t.id))}
            ref={(el) => { if (el) el.indeterminate = items.some((t) => sel.has(t.id)) && !items.every((t) => sel.has(t.id)); }}
            onChange={(e) => onSel(items.map((t) => t.id), e.target.checked)}
          />
        )}
        <button type="button" onClick={onToggle} className="flex items-center gap-8 min-w-0 text-left" aria-expanded={!collapsed}>
          {collapsed ? <ChevronRight size={15} className="text-text-tertiary" /> : <ChevronDown size={15} className="text-text-tertiary" />}
          {s ? (
            <span className={`w-[28px] h-[28px] rounded-[8px] flex items-center justify-center shrink-0 ${actiu ? "bg-brand text-white shadow-sm" : "bg-slate-200 text-slate-600"}`}>
              <Rocket size={14} />
            </span>
          ) : (
            <span className="w-[28px] h-[28px] rounded-[8px] flex items-center justify-center bg-slate-200 text-slate-600 shrink-0">
              <Inbox size={14} />
            </span>
          )}
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <span className="text-[14px] font-bold text-text-primary truncate">{s ? s.nom : "Backlog"}</span>
              {actiu && <span className="text-[10px] font-bold uppercase tracking-wide text-white bg-brand px-6 py-[1px] rounded-pill">Actiu</span>}
              {s?.estat === "PLANIFICAT" && <span className="text-[10px] font-bold uppercase tracking-wide text-slate-600 bg-slate-200 px-6 py-[1px] rounded-pill">Planificat</span>}
            </span>
            {s?.objectiu && <span className="block text-[12px] text-text-secondary truncate max-w-[520px]">{s.objectiu}</span>}
          </span>
        </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-12 gap-y-6 ml-auto text-[12px] text-text-secondary">
          {s && (s.dataInici || s.dataFi) && (
            <span className="hidden sm:flex items-center gap-4 tabular-nums">
              <CalendarRange size={13} />
              {s.dataInici ? formatDia(s.dataInici) : "?"} – {s.dataFi ? formatDia(s.dataFi) : "?"}
            </span>
          )}
          <span className="tabular-nums">
            {stats.total} {stats.total === 1 ? "targeta" : "targetes"}
            {stats.punts > 0 && <> · {stats.punts} punts</>}
          </span>
          {s && stats.total > 0 && (
            <span className="hidden md:block w-[80px]"><ProgressBar value={stats.progres} /></span>
          )}
          {s && canSprints && (
            <span className="flex items-center gap-4">
              {s.estat === "PLANIFICAT" && (
                <ActionButton size="sm" onClick={() => onStartSprint(s)} disabled={hiHaActiu} title={hiHaActiu ? "Ja hi ha un sprint actiu" : "Iniciar sprint"}>
                  <Play size={12} /> Iniciar
                </ActionButton>
              )}
              {actiu && (
                <ActionButton size="sm" variant="success" onClick={() => onCloseSprint(s)}>
                  <CircleCheck size={12} /> Tancar sprint
                </ActionButton>
              )}
              <IconButton label={`Editar ${s.nom}`} size={28} onClick={() => onEditSprint(s)} className="hover:!bg-white">
                <Pencil size={13} />
              </IconButton>
              {s.estat === "PLANIFICAT" && (
                <IconButton label={`Eliminar ${s.nom}`} tone="danger" size={28} onClick={() => onDeleteSprint(s)}>
                  <Trash2 size={13} />
                </IconButton>
              )}
            </span>
          )}
        </div>
      </header>

      {/* Files */}
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onAnimationStart={() => setAnimant(true)}
            onAnimationComplete={() => setAnimant(false)}
            className={animant ? "overflow-hidden" : ""}
          >
            <div ref={listRef} className="divide-y divide-border">
              {items.map((t, i) => (
                <div key={t.id} data-row-id={t.id}>
                  {over !== null && over === visibleIndex(items, i, dragId) && t.id !== dragId && <div className="h-[3px] bg-brand" />}
                  <FilaTasca
                    tasca={t}
                    slug={slug}
                    columna={columnes.find((c) => c.id === t.columnaId)}
                    sprints={sprints}
                    canEdit={canEdit}
                    dragging={dragId === t.id}
                    selected={sel.has(t.id)}
                    onSelect={(on) => onSel([t.id], on)}
                    onOpen={onOpen}
                    onDragStart={() => setDragId(t.id)}
                    onDragEnd={() => { setDragId(null); setOver(null); }}
                    onMoveTo={(sprintId) => onMove(t.id, sprintId, (items[items.length - 1]?.ordre ?? 0) + 1000)}
                  />
                </div>
              ))}
              {over !== null && over >= items.filter((t) => t.id !== dragId).length && <div className="h-[3px] bg-brand" />}
              {items.length === 0 && (
                <EmptyState
                  compact
                  icon={s ? <Rocket size={15} /> : <Inbox size={15} />}
                  title={s ? "Sprint sense targetes" : "El backlog és buit"}
                  text={s ? "Arrossega-hi targetes del backlog o afegeix-ne de noves per planificar-lo." : "Les targetes noves que no assignis a cap sprint apareixeran aquí."}
                />
              )}
            </div>
            {canEdit && (
              <div className="border-t border-border bg-slate-50/40 pt-8 rounded-b-[13px]">
                <QuickAdd onAdd={(titol) => onQuickAdd(seccio.id, titol)} label={s ? "Afegeix una targeta al sprint" : "Afegeix una targeta al backlog"} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function visibleIndex(items: TascaDTO[], i: number, dragId: string | null): number {
  let n = 0;
  for (let k = 0; k < i; k++) if (items[k].id !== dragId) n++;
  return n;
}

function FilaTasca({
  tasca, slug, columna, sprints, canEdit, dragging, selected, onSelect, onOpen, onDragStart, onDragEnd, onMoveTo,
}: {
  selected: boolean;
  onSelect: (on: boolean) => void;
  tasca: TascaDTO;
  slug: string;
  columna: ColumnaDTO | undefined;
  sprints: SprintDTO[];
  canEdit: boolean;
  dragging: boolean;
  onOpen: (id: string) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onMoveTo: (sprintId: string | null) => void;
}) {
  const cc = colorClasses(columna?.color ?? "slate");
  const destins: Array<{ id: string | null; nom: string }> = [
    ...sprints.filter((s) => s.id !== tasca.sprintId).map((s) => ({ id: s.id, nom: s.nom })),
    ...(tasca.sprintId ? [{ id: null, nom: "Backlog" }] : []),
  ];
  return (
    <div
      draggable={canEdit}
      onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, tasca.id); e.dataTransfer.effectAllowed = "move"; onDragStart(); }}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(tasca.id)}
      className={`group flex items-center gap-8 sm:gap-10 px-10 py-8 cursor-pointer transition-colors ${selected ? "bg-brand-light/60 hover:bg-brand-light" : "bg-surface hover:bg-slate-50"} ${dragging ? "opacity-40" : ""}`}
    >
      {canEdit && <GripVertical size={14} className="hidden sm:block text-slate-300 group-hover:text-slate-400 shrink-0 cursor-grab" aria-hidden />}
      {canEdit && (
        <input
          type="checkbox"
          checked={selected}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onSelect(e.target.checked)}
          className="w-[15px] h-[15px] accent-brand cursor-pointer shrink-0"
          aria-label={`Selecciona ${clauTasca(slug, tasca.numero)}`}
        />
      )}
      <TipusIcon tipus={tasca.tipus} size={11} />
      <span className={`text-[11px] font-semibold tabular-nums sm:w-[60px] shrink-0 ${columna?.finalitza ? "text-text-tertiary line-through" : "text-text-tertiary"}`}>
        {clauTasca(slug, tasca.numero)}
      </span>
      <span className={`flex-1 min-w-0 truncate text-[13px] ${columna?.finalitza ? "text-text-secondary" : "text-text-primary"}`}>{tasca.titol}</span>
      <span className="hidden lg:flex items-center gap-4">
        {tasca.etiquetes.slice(0, 2).map((e) => <EtiquetaChip key={e} text={e} />)}
      </span>
      {columna && (
        <span className={`hidden sm:inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-wide px-6 py-[2px] rounded-pill ${cc.soft} ${cc.text}`}>
          <span className={`w-[6px] h-[6px] rounded-full ${cc.dot}`} />
          {columna.nom}
        </span>
      )}
      <PrioritatIcon prioritat={tasca.prioritat} size={13} />
      <span className="hidden sm:flex w-[24px] justify-center"><PuntsPill punts={tasca.punts} /></span>
      <span className="sm:w-[56px] flex justify-end"><AvatarStack membres={tasca.assignats} size={20} max={2} /></span>
      {canEdit && destins.length > 0 && (
        <span onClick={(e) => e.stopPropagation()}>
          <Popover
            align="right"
            width={220}
            trigger={(_o, toggle) => (
              <IconButton label={`Moure ${clauTasca(slug, tasca.numero)} a...`} size={26} onClick={toggle} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:!bg-white">
                <ArrowRightLeft size={13} />
              </IconButton>
            )}
          >
            {(close) => (
              <div>
                <MenuLabel>Moure a</MenuLabel>
                {destins.map((d) => (
                  <MenuItem key={d.id ?? "backlog"} onClick={() => { onMoveTo(d.id); close(); }}>
                    {d.id ? <Rocket size={13} className="text-text-tertiary" /> : <Inbox size={13} className="text-text-tertiary" />}
                    <span className="truncate">{d.nom}</span>
                  </MenuItem>
                ))}
              </div>
            )}
          </Popover>
        </span>
      )}
    </div>
  );
}

/** Barra d'accions en bloc (selecció múltiple del backlog). */
function BarraLot({
  n, sprints, columnes, membres, busy, onClear, onAccio,
}: {
  n: number;
  sprints: SprintDTO[];
  columnes: ColumnaDTO[];
  membres: MembreTauler[];
  busy: boolean;
  onClear: () => void;
  onAccio: (a: AccioLot) => void;
}) {
  const boto = "inline-flex items-center gap-6 h-[32px] px-10 rounded-small text-[12px] font-semibold text-white/90 hover:text-white hover:bg-white/15 transition-colors disabled:opacity-40 disabled:pointer-events-none";
  // La barra és a baix de la pantalla: els menús s'obren cap amunt
  const menu = (label: string, Icon: typeof Rocket, width: number, content: (close: () => void) => React.ReactNode) => (
    <Popover
      side="top"
      width={width}
      trigger={(open, toggle) => (
        <button type="button" disabled={busy} onClick={toggle} aria-haspopup="true" aria-expanded={open} aria-label={label} title={label} className={`${boto} ${open ? "bg-white/15 text-white" : ""}`}>
          <Icon size={14} /> <span className="hidden sm:inline">{label}</span>
        </button>
      )}
    >
      {content}
    </Popover>
  );
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      // A mòbil la navegació inferior de Clio ocupa ~56 px
      className="sticky bottom-[72px] lg:bottom-16 z-20 flex flex-wrap items-center gap-2 pl-8 pr-6 py-6 rounded-card bg-slate-900/95 backdrop-blur text-white shadow-[0_16px_40px_-12px_rgba(13,27,42,0.55)] ring-1 ring-white/10"
      role="toolbar"
      aria-label="Accions sobre la selecció"
    >
      <span className="inline-flex items-center gap-6 pl-2 pr-8 text-[12px] font-semibold" aria-live="polite">
        <span className="min-w-[22px] h-[22px] px-6 inline-flex items-center justify-center rounded-pill bg-white text-slate-900 text-[11px] font-bold tabular-nums">{n}</span>
        <span className="hidden sm:inline">{n === 1 ? "seleccionada" : "seleccionades"}</span>
        <span className="sr-only sm:hidden">{n === 1 ? "seleccionada" : "seleccionades"}</span>
      </span>
      <span className="hidden sm:block w-[1px] h-[20px] bg-white/15 mx-4" aria-hidden />
      {menu("Moure a", ArrowRightLeft, 220, (close) => (
        <div>
          <MenuLabel>Moure a</MenuLabel>
          {sprints.map((s) => (
            <MenuItem key={s.id} onClick={() => { onAccio({ accio: "sprint", sprintId: s.id }); close(); }}>
              <Rocket size={13} className="text-text-tertiary" /> <span className="truncate">{s.nom}</span>
            </MenuItem>
          ))}
          <MenuItem onClick={() => { onAccio({ accio: "sprint", sprintId: null }); close(); }}>
            <Inbox size={13} className="text-text-tertiary" /> Backlog
          </MenuItem>
        </div>
      ))}
      {menu("Estat", Columns3, 200, (close) => (
        <div>
          <MenuLabel>Canvia l&apos;estat</MenuLabel>
          {columnes.map((c) => (
            <MenuItem key={c.id} onClick={() => { onAccio({ accio: "estat", columnaId: c.id }); close(); }}>
              <span className={`w-[8px] h-[8px] rounded-full ${colorClasses(c.color).dot}`} /> {c.nom}
            </MenuItem>
          ))}
        </div>
      ))}
      {menu("Assigna", UserPlus, 240, (close) => (
        <div>
          <MenuLabel>Assigna a</MenuLabel>
          <div className="max-h-[260px] overflow-y-auto">
            {membres.map((m) => (
              <MenuItem key={m.id} onClick={() => { onAccio({ accio: "assignar", userId: m.id }); close(); }}>
                <Avatar membre={m} size={20} ring={false} /> <span className="truncate">{m.name}</span>
              </MenuItem>
            ))}
          </div>
        </div>
      ))}
      {menu("Prioritat", Flag, 180, (close) => (
        <div>
          <MenuLabel>Prioritat</MenuLabel>
          {[...PRIORITATS].reverse().map((p) => (
            <MenuItem key={p} onClick={() => { onAccio({ accio: "prioritat", prioritat: p }); close(); }}>
              <PrioritatIcon prioritat={p} size={13} /> {PRIORITAT_META[p].label}
            </MenuItem>
          ))}
        </div>
      ))}
      <button type="button" disabled={busy} onClick={() => onAccio({ accio: "arxivar" })} className={boto} aria-label="Arxiva" title="Arxiva (les targetes de sprints oberts en surten)">
        <Archive size={14} /> <span className="hidden sm:inline">Arxiva</span>
      </button>
      <button type="button" disabled={busy} onClick={() => onAccio({ accio: "eliminar" })} className={`${boto} text-rose-200 hover:!bg-rose-600 hover:!text-white`} aria-label="Elimina" title="Elimina">
        <Trash2 size={14} /> <span className="hidden sm:inline">Elimina</span>
      </button>
      <IconButton label="Buidar la selecció" tone="onDark" size={30} onClick={onClear} className="ml-auto">
        <X size={15} />
      </IconButton>
    </motion.div>
  );
}
