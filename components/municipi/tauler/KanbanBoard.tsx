"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Archive, CheckCircle2, Plus } from "lucide-react";
import { colorClasses, ordrePerIndex, type ColumnaDTO, type TascaDTO } from "@/lib/municipi-tauler";
import { DRAG_MIME, TascaCard } from "./TascaCard";

interface Props {
  slug: string;
  columnes: ColumnaDTO[];
  /** Targetes de l'abast actual (sprint actiu o backlog), ja filtrades */
  tasques: TascaDTO[];
  /** Nombre real de targetes per columna (sense filtres), per al límit WIP */
  comptesWip: Record<string, number>;
  canEdit: boolean;
  onOpen: (id: string) => void;
  onMove: (id: string, columnaId: string, ordre: number) => void;
  onQuickAdd: (columnaId: string, titol: string) => Promise<void>;
  /** Arxiva les targetes (visibles) d'una columna final; només sense sprint actiu */
  onArchiveDone?: (ids: string[]) => void;
}

/** Posició d'inserció segons la Y del punter respecte al centre de cada targeta. */
function indexInsercio(list: HTMLElement, clientY: number, dragId: string | null): number {
  const cards = Array.from(list.querySelectorAll<HTMLElement>("[data-card-id]")).filter((el) => el.dataset.cardId !== dragId);
  for (let i = 0; i < cards.length; i++) {
    const r = cards[i].getBoundingClientRect();
    if (clientY < r.top + r.height / 2) return i;
  }
  return cards.length;
}

export function KanbanBoard({ slug, columnes, tasques, comptesWip, canEdit, onOpen, onMove, onQuickAdd, onArchiveDone }: Props) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ columnaId: string; index: number } | null>(null);
  const lists = useRef<Record<string, HTMLDivElement | null>>({});

  function handleDrop(columnaId: string, e: React.DragEvent) {
    e.preventDefault();
    const id = e.dataTransfer.getData(DRAG_MIME) || dragId;
    const index = over?.columnaId === columnaId ? over.index : 0;
    setOver(null);
    setDragId(null);
    if (!id) return;
    const ordres = tasques.filter((t) => t.columnaId === columnaId && t.id !== id).map((t) => t.ordre);
    const moguda = tasques.find((t) => t.id === id);
    const ordre = ordrePerIndex(ordres, index);
    if (moguda && moguda.columnaId === columnaId && Math.abs(moguda.ordre - ordre) < 1e-9) return;
    onMove(id, columnaId, ordre);
  }

  return (
    <div className="flex gap-12 overflow-x-auto pb-12 -mx-4 px-4 snap-x">
      {columnes.map((col) => {
        const items = tasques.filter((t) => t.columnaId === col.id);
        const cc = colorClasses(col.color);
        const count = comptesWip[col.id] ?? items.length;
        const excedit = col.limitWip !== null && count > col.limitWip;
        const punts = items.reduce((a, t) => a + (t.punts ?? 0), 0);
        const isOver = over?.columnaId === col.id;

        return (
          <section
            key={col.id}
            aria-label={col.nom}
            className={`snap-start flex-1 min-w-[264px] max-w-[380px] flex flex-col rounded-[14px] border transition-colors ${
              isOver ? `bg-white ring-2 ${cc.ring} border-transparent` : excedit ? "bg-rose-50/50 border-rose-200" : "bg-slate-100/70 border-transparent"
            }`}
            onDragOver={(e) => {
              if (!canEdit || !e.dataTransfer.types.includes(DRAG_MIME)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              const list = lists.current[col.id];
              const index = list ? indexInsercio(list, e.clientY, dragId) : 0;
              if (!isOver || over?.index !== index) setOver({ columnaId: col.id, index });
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o?.columnaId === col.id ? null : o));
            }}
            onDrop={(e) => canEdit && handleDrop(col.id, e)}
          >
            {/* Capçalera de columna */}
            <header className="px-12 pt-12 pb-8">
              <div className="flex items-center gap-8">
                <span className={`w-[8px] h-[8px] rounded-full ${cc.dot}`} />
                <h3 className="text-[12px] font-bold uppercase tracking-[0.6px] text-text-secondary truncate">{col.nom}</h3>
                {col.finalitza && <CheckCircle2 size={13} className="text-emerald-500 shrink-0" aria-label="Columna final" />}
                <span
                  className={`ml-auto text-[11px] font-bold tabular-nums px-6 py-[1px] rounded-pill ${
                    excedit ? "bg-rose-500 text-white" : "bg-white text-text-secondary"
                  }`}
                  title={col.limitWip !== null ? `Límit WIP: ${col.limitWip}` : undefined}
                >
                  {count}
                  {col.limitWip !== null && <span className={excedit ? "text-white/80" : "text-text-tertiary"}>/{col.limitWip}</span>}
                </span>
              </div>
              {punts > 0 && <p className="text-[10px] text-text-tertiary mt-3 pl-16 tabular-nums">{punts} punts</p>}
              {col.finalitza && onArchiveDone && items.length > 0 && (
                <button
                  type="button"
                  onClick={() => onArchiveDone(items.map((t) => t.id))}
                  className="mt-4 ml-12 inline-flex items-center gap-4 text-[11px] font-medium text-text-tertiary hover:text-text-primary"
                  title="Treu del tauler les targetes completades (es poden recuperar)"
                >
                  <Archive size={12} /> {items.length === 1 ? "Arxiva la completada" : `Arxiva les ${items.length} completades`}
                </button>
              )}
            </header>

            {/* Targetes */}
            <div ref={(el) => { lists.current[col.id] = el; }} className="flex-1 px-8 pb-8 space-y-8 min-h-[80px]">
              <AnimatePresence initial={false}>
                {items.map((t, i) => (
                  <motion.div
                    key={t.id}
                    layout="position"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    data-card-id={t.id}
                  >
                    {isOver && over.index === indexVisible(items, i, dragId) && t.id !== dragId && <DropLine className={cc.bar} />}
                    <TascaCard
                      tasca={t}
                      slug={slug}
                      finalitzada={col.finalitza}
                      draggable={canEdit}
                      dragging={dragId === t.id}
                      onOpen={onOpen}
                      onDragStart={setDragId}
                      onDragEnd={() => { setDragId(null); setOver(null); }}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
              {isOver && over.index >= items.filter((t) => t.id !== dragId).length && <DropLine className={cc.bar} />}
              {items.length === 0 && !isOver && (
                <div className="h-[64px] rounded-[10px] border-2 border-dashed border-slate-200 flex items-center justify-center text-[11px] text-text-tertiary">
                  {canEdit ? "Arrossega targetes aquí" : "Sense targetes"}
                </div>
              )}
            </div>

            {canEdit && !col.finalitza && <QuickAdd onAdd={(titol) => onQuickAdd(col.id, titol)} />}
          </section>
        );
      })}
    </div>
  );
}

/** Índex d'una targeta sense comptar la que s'arrossega (per alinear la línia d'inserció). */
function indexVisible(items: TascaDTO[], i: number, dragId: string | null): number {
  let n = 0;
  for (let k = 0; k < i; k++) if (items[k].id !== dragId) n++;
  return n;
}

function DropLine({ className }: { className: string }) {
  return <div className={`h-[3px] rounded-full mb-8 ${className}`} />;
}

export function QuickAdd({ onAdd, label = "Afegeix una targeta" }: { onAdd: (titol: string) => Promise<void>; label?: string }) {
  const [open, setOpen] = useState(false);
  const [titol, setTitol] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const t = titol.trim();
    if (!t) return;
    setBusy(true);
    try {
      await onAdd(t);
      setTitol("");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-8 mb-8 flex items-center gap-6 px-8 py-6 rounded-small text-[12px] font-medium text-text-tertiary hover:text-text-primary hover:bg-white/80 transition-colors"
      >
        <Plus size={14} /> {label}
      </button>
    );
  }
  return (
    <div className="mx-8 mb-8 bg-surface rounded-[10px] border border-border shadow-card p-8">
      <textarea
        autoFocus
        rows={2}
        value={titol}
        disabled={busy}
        onChange={(e) => setTitol(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
          if (e.key === "Escape") { setOpen(false); setTitol(""); }
        }}
        placeholder="Què cal fer? (Enter per crear)"
        className="w-full resize-none text-[13px] outline-none placeholder:text-text-tertiary"
      />
      <div className="flex items-center justify-end gap-6 mt-4">
        <button type="button" onClick={() => { setOpen(false); setTitol(""); }} className="text-[12px] text-text-tertiary hover:text-text-primary px-6 py-4">
          Cancel·la
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={busy || !titol.trim()}
          className="text-[12px] font-semibold px-10 py-5 rounded-small bg-brand text-white hover:bg-brand-hover disabled:opacity-50"
        >
          Crear
        </button>
      </div>
    </div>
  );
}
