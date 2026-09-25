"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { Save, Loader2, ChevronsDown } from "lucide-react";
import { useUnsavedChangesWarning, useDriveEditorSave } from "./useUnsavedChangesWarning";
import { colLabel } from "./preview/csv";
import { SaveStatus, btn } from "./preview/ui";

const ROW_PAGE = 500;

interface Sheet {
  name: string;
  rows: string[][];
}

interface DriveEditorExcelProps {
  nodeId: string;
  initialSheets: Sheet[];
  onSaved?: () => void;
  /** Notifica si hi ha canvis sense desar (p.ex. per confirmar abans de sortir) */
  onDirtyChange?: (dirty: boolean) => void;
}

export function DriveEditorExcel({ nodeId, initialSheets, onSaved, onDirtyChange }: DriveEditorExcelProps) {
  const [sheets, setSheets] = useState<Sheet[]>(initialSheets);
  const [activeSheet, setActiveSheet] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Renderitzar milers de files amb <input> penja el navegador: es mostren per blocs
  const [visibleRows, setVisibleRows] = useState(ROW_PAGE);
  /** Revisió de les dades: si canvia durant el desat, els canvis nous continuen "sense desar" */
  const revRef = useRef(0);
  const savingRef = useRef(false);
  const sheetsRef = useRef(sheets);
  sheetsRef.current = sheets;
  useUnsavedChangesWarning(dirty);
  const { save: saveContent } = useDriveEditorSave();
  useEffect(() => { setVisibleRows(ROW_PAGE); }, [activeSheet]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  function updateCell(rowIdx: number, colIdx: number, value: string) {
    setSheets((prev) => {
      const next = prev.map((s, si) => {
        if (si !== activeSheet) return s;
        const rows = s.rows.map((r) => [...(r ?? [])]);
        // Les files del full poden ser "esparses" (més curtes que la més llarga):
        // cal allargar-les perquè es puguin editar totes les columnes visibles
        while (rows.length <= rowIdx) rows.push([]);
        const row = rows[rowIdx];
        while (row.length <= colIdx) row.push("");
        row[colIdx] = value;
        return { ...s, rows };
      });
      return next;
    });
    revRef.current++;
    setSaved(false);
    setDirty(true);
  }

  const save = useCallback(async () => {
    // Evita dos PUT simultanis (Ctrl+S repetit)
    if (savingRef.current) return;
    savingRef.current = true;
    const rev = revRef.current;
    setSaving(true);
    setError(null);
    try {
      await saveContent(nodeId, { type: "xlsx", sheets: sheetsRef.current });
      if (revRef.current === rev) { setSaved(true); setDirty(false); }
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desant el fitxer");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [nodeId, onSaved, saveContent]);

  // Ctrl+S / Cmd+S
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  const current = sheets[activeSheet];
  if (!current) return null;
  const maxCols = Math.max(1, current.rows.reduce((m, r) => Math.max(m, r?.length ?? 0), 0));

  return (
    <div className="flex flex-col h-full bg-surface">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-12 px-12 sm:px-16 py-8 border-b border-border bg-surface shrink-0">
        <div className="flex items-center gap-10 min-w-0">
          <span className="hidden sm:inline text-[12px] text-text-secondary tabular-nums">
            {current.rows.length.toLocaleString("ca-ES")} files · {maxCols} columnes
          </span>
          <SaveStatus saving={saving} saved={saved} dirty={dirty} error={error} />
        </div>
        <button type="button" onClick={save} disabled={saving} className={`${btn.primary} shrink-0`} title="Desar (Ctrl+S)">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Desar
        </button>
      </div>

      {/* Taula */}
      <div className="flex-1 overflow-auto bg-background">
        <table className="border-collapse text-[12px] bg-surface">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 w-[44px] bg-background border border-border" />
              {Array.from({ length: maxCols }, (_, ci) => (
                <th key={ci} scope="col" className="bg-background border border-border text-[11px] font-semibold text-text-secondary px-6 py-4 min-w-[100px]">
                  {colLabel(ci)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {current.rows.slice(0, visibleRows).map((row, ri) => (
              <tr key={ri}>
                <th scope="row" className="w-[44px] bg-background border border-border text-center text-[11px] font-medium text-text-tertiary sticky left-0 tabular-nums">
                  {ri + 1}
                </th>
                {Array.from({ length: maxCols }, (_, ci) => (row ?? [])[ci]).map((cell, ci) => (
                  <td key={ci} className="border border-border min-w-[100px] p-0">
                    <input
                      value={cell === null || cell === undefined ? "" : String(cell)}
                      onChange={(e) => updateCell(ri, ci, e.target.value)}
                      aria-label={`Cel·la ${colLabel(ci)}${ri + 1}`}
                      className="w-full min-h-[30px] px-8 py-4 outline-none bg-transparent text-text-primary focus:bg-brand-light/60 focus:shadow-[inset_0_0_0_2px_#0f4c81] focus-visible:!outline-none"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {current.rows.length > visibleRows && (
          <div className="p-12">
            <button type="button" onClick={() => setVisibleRows((v) => v + ROW_PAGE)} className={btn.secondary}>
              <ChevronsDown size={14} />
              Mostrar {Math.min(ROW_PAGE, current.rows.length - visibleRows)} files més ({visibleRows.toLocaleString("ca-ES")} de {current.rows.length.toLocaleString("ca-ES")})
            </button>
          </div>
        )}
      </div>

      {/* Pestanyes de fulls (a baix, com a Excel) */}
      {sheets.length > 0 && (
        <div role="tablist" aria-label="Fulls" className="flex items-center gap-2 px-8 border-t border-border bg-background overflow-x-auto hide-scrollbar shrink-0">
          {sheets.map((s, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={i === activeSheet}
              onClick={() => setActiveSheet(i)}
              className={`min-h-[36px] px-14 text-[12px] font-medium whitespace-nowrap border-t-2 -mt-px transition-colors ${
                i === activeSheet
                  ? "border-brand text-brand bg-surface"
                  : "border-transparent text-text-secondary hover:text-text-primary hover:bg-surface/60"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
