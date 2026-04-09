"use client";

import { useState } from "react";
import { Save } from "lucide-react";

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

  function updateCell(rowIdx: number, colIdx: number, value: string) {
    setSheets((prev) => {
      const next = prev.map((s, si) =>
        si === activeSheet
          ? {
              ...s,
              rows: s.rows.map((row, ri) =>
                ri === rowIdx ? row.map((cell, ci) => (ci === colIdx ? value : cell)) : row
              ),
            }
          : s
      );
      return next;
    });
    setSaved(false);
  }

  async function save() {
    setSaving(true);
    try {
      await fetch(`/api/drive/nodes/${nodeId}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "xlsx", sheets }),
      });
      setSaved(true);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  const current = sheets[activeSheet];
  if (!current) return null;

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex items-center justify-between px-16 py-8 border-b border-border bg-surface">
        <div className="flex items-center gap-0">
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
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-6 text-[12px] px-12 py-6 bg-brand text-white rounded-small hover:bg-brand-hover transition-colors disabled:opacity-50"
        >
          <Save size={13} />
          {saving ? "Desant..." : saved ? "Desat" : "Desar"}
        </button>
      </div>

      {/* Taula */}
      <div className="flex-1 overflow-auto">
        <table className="border-collapse text-[12px] w-full">
          <tbody>
            {current.rows.map((row, ri) => (
              <tr key={ri}>
                <td className="w-[32px] bg-surface border border-border text-center text-[10px] text-text-tertiary sticky left-0">
                  {ri + 1}
                </td>
                {row.map((cell, ci) => (
                  <td key={ci} className="border border-border min-w-[80px] p-0">
                    <input
                      value={cell ?? ""}
                      onChange={(e) => updateCell(ri, ci, e.target.value)}
                      className="w-full px-6 py-4 outline-none bg-transparent focus:bg-brand/5 text-text-primary"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
