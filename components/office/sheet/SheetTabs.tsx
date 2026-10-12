"use client";

/**
 * Barra de pestanyes dels fulls: navegació, afegir, canviar el nom (doble clic),
 * menú contextual (duplicar, moure, color, amagar/mostrar, eliminar) i
 * reordenació arrossegant.
 */

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Eye, EyeOff, MoveLeft, MoveRight, Palette, Pencil, Plus, Trash2 } from "lucide-react";
import { ColorPalette, MenuItem, MenuLabel, MenuSep, Popover } from "@/components/office/common/ribbon";

export interface TabInfo { name: string; color?: string; hidden?: boolean }

export function SheetTabs({ sheets, active, readOnly, onSelect, onAdd, onRename, onDelete, onDuplicate, onMove, onColor, onHide, onUnhide }: {
  sheets: TabInfo[];
  active: number;
  readOnly?: boolean;
  onSelect: (i: number) => void;
  onAdd: () => void;
  onRename: (i: number, name: string) => string | null;
  onDelete: (i: number) => void;
  onDuplicate: (i: number) => void;
  onMove: (from: number, to: number) => void;
  onColor: (i: number, color: string | undefined) => void;
  onHide: (i: number) => void;
  onUnhide: (i: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ i: number; x: number; y: number; color?: boolean } | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-tab="${active}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);

  const visible = sheets.map((s, i) => ({ ...s, i })).filter((s) => !s.hidden);
  const hidden = sheets.map((s, i) => ({ ...s, i })).filter((s) => s.hidden);

  const commitRename = () => {
    if (renaming === null) return;
    const err = onRename(renaming, draft);
    if (err) { setError(err); return; }
    setRenaming(null); setError(null);
  };

  const step = (d: 1 | -1) => {
    const pos = visible.findIndex((s) => s.i === active);
    const next = visible[pos + d];
    if (next) onSelect(next.i);
  };

  return (
    <div className="shrink-0 relative flex items-stretch h-[32px] border-t border-border bg-background select-none">
      <div className="flex items-center px-4 gap-1 border-r border-border">
        <button type="button" aria-label="Full anterior" title="Full anterior (Ctrl+Re Pàg)" onClick={() => step(-1)} className="w-[24px] h-[24px] inline-flex items-center justify-center rounded text-text-secondary hover:bg-surface"><ChevronLeft size={14} /></button>
        <button type="button" aria-label="Full següent" title="Full següent (Ctrl+Av Pàg)" onClick={() => step(1)} className="w-[24px] h-[24px] inline-flex items-center justify-center rounded text-text-secondary hover:bg-surface"><ChevronRight size={14} /></button>
        {!readOnly && (
          <button type="button" aria-label="Full nou" title="Full nou (Maj+F11)" onClick={onAdd} className="w-[24px] h-[24px] inline-flex items-center justify-center rounded text-[#217346] hover:bg-surface"><Plus size={15} /></button>
        )}
      </div>
      <div ref={scroller} role="tablist" aria-label="Fulls" className="flex-1 min-w-0 flex items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visible.map((s) => {
          const on = s.i === active;
          return (
            <div
              key={s.i}
              data-tab={s.i}
              role="tab"
              aria-selected={on}
              tabIndex={0}
              draggable={!readOnly && renaming === null}
              onDragStart={(e) => { setDragIdx(s.i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(s.i)); }}
              onDragOver={(e) => { if (dragIdx !== null) { e.preventDefault(); setOverIdx(s.i); } }}
              onDragLeave={() => setOverIdx((o) => (o === s.i ? null : o))}
              onDrop={(e) => { e.preventDefault(); if (dragIdx !== null && dragIdx !== s.i) onMove(dragIdx, s.i); setDragIdx(null); setOverIdx(null); }}
              onDragEnd={() => { setDragIdx(null); setOverIdx(null); }}
              onClick={() => onSelect(s.i)}
              onDoubleClick={() => { if (!readOnly) { setRenaming(s.i); setDraft(s.name); setError(null); } }}
              onContextMenu={(e) => { e.preventDefault(); onSelect(s.i); setMenu({ i: s.i, x: e.clientX, y: e.clientY }); }}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelect(s.i); if (e.key === "F2" && !readOnly) { setRenaming(s.i); setDraft(s.name); } }}
              className={`relative flex items-center gap-6 px-14 min-w-[64px] max-w-[220px] text-[12.5px] whitespace-nowrap cursor-pointer border-r border-border transition-colors ${
                on ? "bg-surface text-[#217346] font-semibold shadow-[inset_0_-2px_0_#217346]" : "text-text-secondary hover:bg-surface/70 hover:text-text-primary"
              } ${overIdx === s.i ? "shadow-[inset_3px_0_0_#217346]" : ""}`}
            >
              {s.color && <span className="absolute left-0 right-0 bottom-0 h-[4px]" style={{ background: s.color, opacity: on ? 0.55 : 1 }} aria-hidden />}
              {renaming === s.i ? (
                <input
                  autoFocus
                  value={draft}
                  aria-label="Nom del full"
                  onChange={(e) => { setDraft(e.target.value); setError(null); }}
                  onBlur={commitRename}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commitRename(); if (e.key === "Escape") { setRenaming(null); setError(null); } }}
                  onClick={(e) => e.stopPropagation()}
                  className={`w-[120px] h-[22px] px-4 text-[12.5px] rounded-[3px] border outline-none ${error ? "border-red-500" : "border-[#217346]"}`}
                  maxLength={31}
                />
              ) : <span className="truncate">{s.name}</span>}
            </div>
          );
        })}
      </div>
      {error && renaming !== null && (
        <div role="alert" className="absolute bottom-[36px] left-[100px] z-50 px-10 py-6 rounded-small bg-red-600 text-white text-[12px] shadow-lg">{error}</div>
      )}
      {menu && (
        <Popover anchor={null} point={{ x: menu.x, y: menu.y }} onClose={() => setMenu(null)} width={menu.color ? 260 : 230}>
          {menu.color ? (
            <ColorPalette value={sheets[menu.i]?.color} onPick={(c) => { onColor(menu.i, c); setMenu(null); }} noneLabel="Sense color" onNone={() => { onColor(menu.i, undefined); setMenu(null); }} />
          ) : (
            <MenuPopoverItems
              readOnly={!!readOnly}
              canDelete={visible.length > 1}
              hidden={hidden}
              onAction={(a, arg) => {
                const i = menu.i;
                if (a === "color") { setMenu({ ...menu, color: true }); return; }
                setMenu(null);
                if (a === "insert") onAdd();
                if (a === "rename") { setRenaming(i); setDraft(sheets[i].name); }
                if (a === "duplicate") onDuplicate(i);
                if (a === "left") onMove(i, Math.max(0, i - 1));
                if (a === "right") onMove(i, Math.min(sheets.length - 1, i + 1));
                if (a === "hide") onHide(i);
                if (a === "unhide" && arg !== undefined) onUnhide(arg);
                if (a === "delete") onDelete(i);
              }}
            />
          )}
        </Popover>
      )}
    </div>
  );
}

function MenuPopoverItems({ readOnly, canDelete, hidden, onAction }: { readOnly: boolean; canDelete: boolean; hidden: { name: string; i: number }[]; onAction: (a: string, arg?: number) => void }) {
  return (
    <>
      <MenuItem icon={<Plus size={14} />} label="Inserir un full" disabled={readOnly} onSelect={() => onAction("insert")} />
      <MenuItem icon={<Pencil size={14} />} label="Canviar el nom" disabled={readOnly} onSelect={() => onAction("rename")} />
      <MenuItem icon={<Copy size={14} />} label="Duplicar" disabled={readOnly} onSelect={() => onAction("duplicate")} />
      <MenuItem icon={<MoveLeft size={14} />} label="Moure a l'esquerra" disabled={readOnly} onSelect={() => onAction("left")} />
      <MenuItem icon={<MoveRight size={14} />} label="Moure a la dreta" disabled={readOnly} onSelect={() => onAction("right")} />
      <MenuItem icon={<Palette size={14} />} label="Color de la pestanya" disabled={readOnly} keepOpen onSelect={() => onAction("color")} />
      <MenuSep />
      <MenuItem icon={<EyeOff size={14} />} label="Amagar" disabled={readOnly || !canDelete} onSelect={() => onAction("hide")} />
      {hidden.length > 0 && (
        <>
          <MenuLabel>Mostrar</MenuLabel>
          {hidden.map((h) => <MenuItem key={h.i} icon={<Eye size={14} />} label={h.name} disabled={readOnly} onSelect={() => onAction("unhide", h.i)} />)}
        </>
      )}
      <MenuSep />
      <MenuItem icon={<Trash2 size={14} />} label="Eliminar" danger disabled={readOnly || !canDelete} onSelect={() => onAction("delete")} />
    </>
  );
}
