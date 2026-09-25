"use client";

import { useState, useEffect, useCallback } from "react";
import { Save } from "lucide-react";
import { useUnsavedChangesWarning, saveDriveContent } from "./useUnsavedChangesWarning";
import { colLabel } from "./preview/csv";

const ROW_PAGE = 500;

interface Sheet {
  name: string;
  rows: string[][];
}

interface DriveEditorExcelProps {
  nodeId: string;
  initialSheets: Sheet[];
  onSaved?: () => void;
}

export function DriveEditorExcel({ nodeId, initialSheets, onSaved }: DriveEditorExcelProps) {
  const [sheets, setSheets] = useState<Sheet[]>(initialSheets);
  const [activeSheet, setActiveSheet] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Renderitzar milers de files amb <input> penja el navegador: es mostren per blocs
  const [visibleRows, setVisibleRows] = useState(ROW_PAGE);
  useUnsavedChangesWarning(dirty);
  useEffect(() => { setVisibleRows(ROW_PAGE); }, [activeSheet]);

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
    setSaved(false);
    setDirty(true);
  }

  const save = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      await saveDriveContent(nodeId, { type: "xlsx", sheets });
      setSaved(true);
      setDirty(false);
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desant el fitxer");
    } finally {
      setSaving(false);
    }
  }, [nodeId, sheets, onSaved]);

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
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-16 py-8 border-b border-border bg-surface">
        <div className="flex items-center gap-0 min-w-0 overflow-x-auto">
          {sheets.map((s, i) => (
            <button
              key={i}
              onClick={() => setActiveSheet(i)}
              className={`px-12 py-6 text-[12px] border-b-2 transition-colors ${
                i === activeSheet
                  ? "border-brand text-text-primary"
                  : "border-transparent text-text-tertiary hover:text-text-secondary"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-10 shrink-0">
          {error && <span className="text-[11px] text-red-600 max-w-[260px] truncate" title={error}>{error}</span>}
          {dirty && !error && <span className="text-[11px] text-amber-600">Canvis sense desar</span>}
          <button
            onClick={save}
            disabled={saving}
            className="flex items-center gap-6 text-[12px] px-12 py-6 bg-brand text-white rounded-small hover:bg-brand-hover transition-colors disabled:opacity-50"
          >
            <Save size={13} />
            {saving ? "Desant..." : saved ? "Desat" : "Desar"}
          </button>
        </div>
      </div>

      {/* Taula */}
      <div className="flex-1 overflow-auto">
        <table className="border-collapse text-[12px]">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 w-[40px] bg-surface border border-border" />
              {Array.from({ length: maxCols }, (_, ci) => (
                <th key={ci} className="bg-surface border border-border text-[10px] font-semibold text-text-tertiary px-6 py-2 min-w-[90px]">
                  {colLabel(ci)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {current.rows.slice(0, visibleRows).map((row, ri) => (
              <tr key={ri}>
                <td className="w-[40px] bg-surface border border-border text-center text-[10px] text-text-tertiary sticky left-0">
                  {ri + 1}
                </td>
                {Array.from({ length: maxCols }, (_, ci) => (row ?? [])[ci]).map((cell, ci) => (
                  <td key={ci} className="border border-border min-w-[90px] p-0">
                    <input
                      value={cell === null || cell === undefined ? "" : String(cell)}
                      onChange={(e) => updateCell(ri, ci, e.target.value)}
                      className="w-full px-6 py-4 outline-none bg-transparent focus:bg-brand/5 text-text-primary"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {current.rows.length > visibleRows && (
          <div className="p-12">
            <button
              onClick={() => setVisibleRows((v) => v + ROW_PAGE)}
              className="text-[12px] px-12 py-6 border border-border rounded-small text-text-secondary hover:text-text-primary"
            >
              Mostrar {Math.min(ROW_PAGE, current.rows.length - visibleRows)} files més ({visibleRows.toLocaleString("ca-ES")} de {current.rows.length.toLocaleString("ca-ES")})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
