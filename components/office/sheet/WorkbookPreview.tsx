"use client";

/**
 * Previsualització de només lectura d'un llibre (panell lateral i visor a
 * pantalla completa): graella virtualitzada amb formats, combinacions, panells
 * immobilitzats, gràfics, valors calculats i pestanyes de fulls.
 */

import { useMemo, useState, useSyncExternalStore } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import type { WorkbookModel } from "@/lib/office/sheet/model";
import { addr } from "@/lib/office/sheet/model";
import { SheetStore } from "@/lib/office/sheet/store";
import { Grid } from "./Grid";
import type { Selection } from "./render";

export function WorkbookPreview({ workbook, truncated, warnings }: { workbook: WorkbookModel; truncated: boolean; warnings?: string[] }) {
  const store = useMemo(() => new SheetStore(workbook), [workbook]);
  const version = useSyncExternalStore(store.subscribe, store.getVersion, store.getVersion);
  const visible = store.data.sheets.map((s, i) => ({ s, i })).filter((x) => !x.s.meta.hidden);
  const [active, setActive] = useState(() => (store.data.sheets[store.data.activeSheet]?.meta.hidden ? visible[0]?.i ?? 0 : store.data.activeSheet));
  const [sel, setSel] = useState<Selection>({ ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], active: { r: 0, c: 0 }, anchor: { r: 0, c: 0 } });
  const [zoom, setZoom] = useState(() => store.sheet(active)?.meta.zoom ?? 100);
  const [showWarn, setShowWarn] = useState(true);
  const sh = store.sheet(active);
  if (!sh) return null;

  const pick = (i: number) => { setActive(i); setSel({ ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], active: { r: 0, c: 0 }, anchor: { r: 0, c: 0 } }); setZoom(store.sheet(i).meta.zoom ?? 100); };
  const pos = visible.findIndex((x) => x.i === active);
  const display = store.display(active, sel.active.r, sel.active.c);
  const cell = sh.get(sel.active.r, sel.active.c);
  const formula = cell?.f !== undefined ? "=" + cell.f : null;

  return (
    <div className="flex flex-col h-full min-h-0 bg-surface border border-border rounded-small overflow-hidden" data-version={version}>
      {(truncated || (warnings && warnings.length > 0)) && showWarn && (
        <div className="shrink-0 flex items-start gap-6 px-10 py-5 bg-amber-50 border-b border-amber-100 text-[11.5px] text-amber-900">
          <AlertTriangle size={13} className="mt-1 shrink-0" />
          <div className="flex-1 min-w-0 space-y-1">
            {truncated && <div>Previsualització parcial: es mostren les primeres files i columnes. Obre el fitxer per veure&apos;l sencer.</div>}
            {warnings?.slice(0, 3).map((w, i) => <div key={i}>{w}</div>)}
          </div>
          <button type="button" aria-label="Tancar l'avís" onClick={() => setShowWarn(false)} className="px-4 text-amber-800 hover:text-amber-950">×</button>
        </div>
      )}
      <div className="shrink-0 flex items-center gap-8 h-[28px] px-8 border-b border-border bg-background text-[12px]">
        <span className="font-medium text-text-secondary w-[52px] shrink-0">{addr(sel.active.r, sel.active.c)}</span>
        <span className="flex-1 min-w-0 truncate text-text-primary" title={formula ?? display?.text ?? ""}>
          {formula ? <span className="font-mono text-[11.5px] text-[#217346]">{formula}</span> : display?.text ?? ""}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" aria-label="Reduir zoom" title="Reduir zoom" onClick={() => setZoom((z) => Math.max(40, z - 10))} className="w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-surface"><Minus size={11} /></button>
          <button type="button" title="Restablir el zoom" onClick={() => setZoom(100)} className="tabular-nums text-[11px] text-text-tertiary w-[34px]">{zoom}%</button>
          <button type="button" aria-label="Augmentar zoom" title="Augmentar zoom" onClick={() => setZoom((z) => Math.min(250, z + 10))} className="w-[20px] h-[20px] inline-flex items-center justify-center rounded hover:bg-surface"><Plus size={11} /></button>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col">
        <Grid
          store={store}
          sheet={active}
          version={version}
          zoom={zoom / 100}
          selection={sel}
          readOnly
          preview
          showGridlines={sh.meta.showGridlines !== false}
          showHeadings={sh.meta.showHeadings !== false}
          editingCell={null}
          onSelect={setSel}
          onZoom={(d) => setZoom((z) => Math.max(40, Math.min(250, z + d)))}
          onLinkOpen={(l) => { if (/^(https?:|mailto:)/i.test(l)) window.open(l, "_blank", "noopener,noreferrer"); }}
        />
      </div>
      {visible.length > 0 && (
        <div className="shrink-0 flex items-stretch h-[30px] border-t border-border bg-background">
          {visible.length > 3 && (
            <div className="flex items-center px-2 border-r border-border">
              <button type="button" aria-label="Full anterior" disabled={pos <= 0} onClick={() => pos > 0 && pick(visible[pos - 1].i)} className="w-[22px] h-[22px] inline-flex items-center justify-center rounded hover:bg-surface disabled:opacity-30"><ChevronLeft size={13} /></button>
              <button type="button" aria-label="Full següent" disabled={pos >= visible.length - 1} onClick={() => pos < visible.length - 1 && pick(visible[pos + 1].i)} className="w-[22px] h-[22px] inline-flex items-center justify-center rounded hover:bg-surface disabled:opacity-30"><ChevronRight size={13} /></button>
            </div>
          )}
          <div role="tablist" aria-label="Fulls" className="flex-1 min-w-0 flex items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {visible.map(({ s, i }) => (
              <button key={i} type="button" role="tab" aria-selected={i === active} onClick={() => pick(i)}
                className={`relative px-12 min-w-[56px] text-[12px] whitespace-nowrap border-r border-border ${i === active ? "bg-surface text-[#217346] font-semibold shadow-[inset_0_-2px_0_#217346]" : "text-text-secondary hover:bg-surface/70"}`}>
                {s.meta.tabColor && <span className="absolute left-0 right-0 bottom-0 h-[3px]" style={{ background: s.meta.tabColor }} aria-hidden />}
                {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
