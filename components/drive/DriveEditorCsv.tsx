"use client";

import { useState, useEffect, useCallback, useRef, KeyboardEvent } from "react";
import { Plus, Trash2, Save, Loader2, Rows3, Columns3 } from "lucide-react";
import { useUnsavedChangesWarning, useDriveEditorSave } from "./useUnsavedChangesWarning";
import { detectDelimiter, type CsvDelimiter } from "./preview/csv";
import { SaveStatus, btn } from "./preview/ui";

interface DriveEditorCsvProps {
  nodeId: string;
  initialContent: string;
  onSaved?: () => void;
  /** Notifica si hi ha canvis sense desar (p.ex. per confirmar abans de sortir) */
  onDirtyChange?: (dirty: boolean) => void;
  /** Codificació i BOM originals (de ?mode=edit) perquè el desat els conservi */
  encoding?: string;
  bom?: boolean;
}

// ── RFC 4180 parser ────────────────────────────────────────────────────────────

function parseCsv(raw: string, delimiter: CsvDelimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;

  // Normalise line endings
  const text = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  while (i < text.length) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          // Escaped quote ""
          field += '"';
          i += 2;
        } else {
          // Closing quote
          inQuotes = false;
          i++;
        }
      } else {
        field += ch;
        i++;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
        i++;
      } else if (ch === delimiter) {
        row.push(field);
        field = "";
        i++;
      } else if (ch === "\n") {
        row.push(field);
        field = "";
        rows.push(row);
        row = [];
        i++;
      } else {
        field += ch;
        i++;
      }
    }
  }

  // Last field / row
  row.push(field);
  if (row.length > 1 || row[0] !== "") {
    rows.push(row);
  }

  return rows.length > 0 ? rows : [[""]];
}

// ── RFC 4180 serialiser ────────────────────────────────────────────────────────

function serializeCsv(grid: string[][], delimiter: CsvDelimiter = ","): string {
  return grid
    .map((row) =>
      row
        .map((cell) => {
          if (cell.includes('"') || cell.includes(delimiter) || cell.includes("\n") || cell.includes("\r")) {
            return `"${cell.replace(/"/g, '""')}"`;
          }
          return cell;
        })
        .join(delimiter)
    )
    .join("\r\n");
}

// ── Column label helpers (A, B, …, Z, AA, AB, …) ─────────────────────────────

function colLabel(index: number): string {
  let label = "";
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

// ── Padding helpers ────────────────────────────────────────────────────────────

const PADDING_ROWS = 3;
const PADDING_COLS = 2;

function withPadding(raw: string[][]): string[][] {
  if (raw.length === 0) return [[""]];

  // Normalise all rows to the same width
  const maxCols = Math.max(...raw.map((r) => r.length));
  let grid = raw.map((r) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push("");
    return padded;
  });

  // Find the last non-empty row
  let lastDataRow = -1;
  for (let r = grid.length - 1; r >= 0; r--) {
    if (grid[r].some((c) => c !== "")) {
      lastDataRow = r;
      break;
    }
  }

  // Find the last non-empty column
  let lastDataCol = -1;
  for (let c = (grid[0]?.length ?? 0) - 1; c >= 0; c--) {
    if (grid.some((r) => r[c] !== "")) {
      lastDataCol = c;
      break;
    }
  }

  const targetRows = Math.max(lastDataRow + 1 + PADDING_ROWS, PADDING_ROWS);
  const targetCols = Math.max(lastDataCol + 1 + PADDING_COLS, PADDING_COLS);

  // Extend rows
  while (grid.length < targetRows) grid.push([]);

  // Extend cols in all rows
  grid = grid.map((r) => {
    const padded = [...r];
    while (padded.length < targetCols) padded.push("");
    return padded;
  });

  return grid;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function DriveEditorCsv({ nodeId, initialContent, onSaved, onDirtyChange, encoding, bom }: DriveEditorCsvProps) {
  // Es conserva el separador original (p.ex. ";" als CSV d'Excel en català) en desar;
  // abans es reescrivia sempre amb "," i el fitxer quedava en una sola columna
  const [delimiter] = useState<CsvDelimiter>(() => detectDelimiter(initialContent));
  const [grid, setGrid] = useState<string[][]>(() =>
    withPadding(parseCsv(initialContent.replace(/^\uFEFF/, ""), detectDelimiter(initialContent)))
  );
  const [selected, setSelected] = useState<[number, number]>([0, 0]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Revisió de la graella: si canvia durant el desat, els canvis nous continuen "sense desar" */
  const revRef = useRef(0);
  const savingRef = useRef(false);
  const gridRef = useRef(grid);
  gridRef.current = grid;
  useUnsavedChangesWarning(dirty);
  const { save: saveContent } = useDriveEditorSave();
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  function markEdited() {
    revRef.current++;
    setSaved(false);
    setDirty(true);
  }

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Focus the selected cell whenever selection changes
  useEffect(() => {
    const key = `${selected[0]}-${selected[1]}`;
    const el = inputRefs.current.get(key);
    if (el) el.focus();
  }, [selected]);

  // ── Serialise & strip trailing empty rows/cols before saving ───────────────

  function trimGrid(g: string[][]): string[][] {
    let lastRow = -1;
    for (let r = g.length - 1; r >= 0; r--) {
      if (g[r].some((c) => c !== "")) { lastRow = r; break; }
    }
    if (lastRow === -1) return [[""]];

    let lastCol = -1;
    for (let c = (g[0]?.length ?? 0) - 1; c >= 0; c--) {
      if (g.some((r) => r[c] !== "")) { lastCol = c; break; }
    }
    if (lastCol === -1) return [[""]];

    return g.slice(0, lastRow + 1).map((r) => r.slice(0, lastCol + 1));
  }

  const save = useCallback(async () => {
    // Evita dos PUT simultanis (Ctrl+S / Ctrl+Enter repetits)
    if (savingRef.current) return;
    savingRef.current = true;
    const rev = revRef.current;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const content = serializeCsv(trimGrid(gridRef.current), delimiter);
      await saveContent(nodeId, {
        type: "text",
        content,
        ...(encoding ? { encoding } : {}),
        ...(bom ? { bom: true } : {}),
      });
      if (revRef.current === rev) { setSaved(true); setDirty(false); }
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desant el fitxer");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [nodeId, onSaved, delimiter, encoding, bom, saveContent]);

  // ── Ctrl+S global handler ──────────────────────────────────────────────────

  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  // ── Cell change ────────────────────────────────────────────────────────────

  function handleChange(r: number, c: number, value: string) {
    markEdited();
    setGrid((prev) => {
      const next = prev.map((row) => [...row]);
      next[r][c] = value;
      return withPadding(next);
    });
  }

  // ── Navigation ─────────────────────────────────────────────────────────────

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>, r: number, c: number) {
    const rows = grid.length;
    const cols = grid[0]?.length ?? 0;

    // Ctrl+Enter → save
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      save();
      return;
    }

    let nextR = r;
    let nextC = c;

    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) {
        if (c > 0) nextC = c - 1;
        else if (r > 0) { nextR = r - 1; nextC = cols - 1; }
      } else {
        if (c < cols - 1) nextC = c + 1;
        else if (r < rows - 1) { nextR = r + 1; nextC = 0; }
      }
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (r < rows - 1) nextR = r + 1;
    } else if (e.key === "ArrowRight" && (e.currentTarget.selectionStart === e.currentTarget.value.length)) {
      if (c < cols - 1) { e.preventDefault(); nextC = c + 1; }
    } else if (e.key === "ArrowLeft" && e.currentTarget.selectionStart === 0) {
      if (c > 0) { e.preventDefault(); nextC = c - 1; }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (r < rows - 1) nextR = r + 1;
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (r > 0) nextR = r - 1;
    } else {
      return; // let other keys work normally
    }

    setSelected([nextR, nextC]);
  }

  // ── Toolbar actions ────────────────────────────────────────────────────────

  function addRow() {
    markEdited();
    setGrid((prev) => {
      const cols = prev[0]?.length ?? 1;
      const next = [...prev, Array(cols).fill("")];
      return withPadding(next);
    });
  }

  function addCol() {
    markEdited();
    setGrid((prev) => withPadding(prev.map((row) => [...row, ""])));
  }

  function deleteRow() {
    // Count non-padding rows
    const dataRows = trimGrid(grid).length;
    if (dataRows <= 1) return;
    markEdited();
    setGrid((prev) => {
      const [r] = selected;
      const next = prev.filter((_, i) => i !== r);
      const newGrid = withPadding(next.length > 0 ? next : [[""]]);
      setSelected(([pr, pc]) => [Math.min(pr, newGrid.length - 1), pc]);
      return newGrid;
    });
  }

  function deleteCol() {
    const dataCols = trimGrid(grid)[0]?.length ?? 1;
    if (dataCols <= 1) return;
    markEdited();
    setGrid((prev) => {
      const [, c] = selected;
      const next = prev.map((row) => row.filter((_, i) => i !== c));
      const newGrid = withPadding(next);
      setSelected(([pr, pc]) => [pr, Math.min(pc, newGrid[0].length - 1)]);
      return newGrid;
    });
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const cols = grid[0]?.length ?? 0;
  const trimmed = trimGrid(grid);
  const dataRowCount = trimmed.length;
  const dataColCount = trimmed[0]?.length ?? 1;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div
      className="flex flex-col h-full"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "s") e.preventDefault();
      }}
    >
      {/* Toolbar */}
      <div className="flex items-center gap-6 px-8 sm:px-12 py-8 border-b border-border bg-surface overflow-x-auto hide-scrollbar shrink-0">
        <div className="flex items-center gap-2" role="group" aria-label="Files">
          <button type="button" onClick={addRow} title="Afegir fila" className={`${btn.ghost} !px-10 !text-[12px]`}>
            <Rows3 size={14} /> <Plus size={11} className="-ml-4" /> <span className="hidden sm:inline">Fila</span>
          </button>
          <button type="button" onClick={deleteRow} disabled={dataRowCount <= 1} title="Eliminar la fila seleccionada" className={`${btn.ghost} !px-10 !text-[12px] hover:!text-red-600`}>
            <Trash2 size={14} /> <span className="hidden sm:inline">Fila</span>
          </button>
        </div>
        <span className="w-px h-[20px] bg-border shrink-0" aria-hidden="true" />
        <div className="flex items-center gap-2" role="group" aria-label="Columnes">
          <button type="button" onClick={addCol} title="Afegir columna" className={`${btn.ghost} !px-10 !text-[12px]`}>
            <Columns3 size={14} /> <Plus size={11} className="-ml-4" /> <span className="hidden sm:inline">Columna</span>
          </button>
          <button type="button" onClick={deleteCol} disabled={dataColCount <= 1} title="Eliminar la columna seleccionada" className={`${btn.ghost} !px-10 !text-[12px] hover:!text-red-600`}>
            <Trash2 size={14} /> <span className="hidden sm:inline">Columna</span>
          </button>
        </div>
        <div className="flex-1" />
        <SaveStatus saving={saving} saved={saved} dirty={dirty} error={error} />
        <button type="button" onClick={save} disabled={saving} className={`${btn.primary} shrink-0`} title="Desar (Ctrl+S)">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Desar
        </button>
      </div>

      {/* Grid */}
      <div className="flex-1 overflow-auto bg-background">
        <table className="border-collapse w-full bg-surface">
          <thead>
            <tr>
              {/* Corner cell */}
              <th className="bg-background text-text-tertiary text-[11px] font-medium px-8 py-4 border border-border sticky top-0 left-0 z-20 min-w-[44px] select-none" />
              {Array.from({ length: cols }, (_, c) => (
                <th
                  key={c}
                  scope="col"
                  className={`text-[11px] font-semibold px-8 py-4 border border-border sticky top-0 z-10 min-w-[100px] text-center select-none ${selected[1] === c ? "bg-brand-light text-brand" : "bg-background text-text-secondary"}`}
                >
                  {colLabel(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, r) => (
              <tr key={r}>
                {/* Row number */}
                <th scope="row" className={`text-[11px] font-medium px-8 py-4 border border-border sticky left-0 z-10 text-right min-w-[44px] select-none tabular-nums ${selected[0] === r ? "bg-brand-light text-brand" : "bg-background text-text-tertiary"}`}>
                  {r + 1}
                </th>
                {row.map((cell, c) => {
                  const isSelected = selected[0] === r && selected[1] === c;
                  return (
                    <td
                      key={c}
                      onClick={() => setSelected([r, c])}
                      className={`border border-border p-0 relative${isSelected ? " ring-2 ring-brand ring-inset" : ""}`}
                    >
                      <input
                        ref={(el) => {
                          const key = `${r}-${c}`;
                          if (el) inputRefs.current.set(key, el);
                          else inputRefs.current.delete(key);
                        }}
                        value={cell}
                        onChange={(e) => handleChange(r, c, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, r, c)}
                        onFocus={() => setSelected([r, c])}
                        aria-label={`Cel·la ${colLabel(c)}${r + 1}`}
                        className="w-full h-full min-h-[30px] px-8 py-4 text-[13px] text-text-primary outline-none border-0 bg-transparent focus:bg-brand-light/50 focus-visible:!outline-none"
                        spellCheck={false}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
