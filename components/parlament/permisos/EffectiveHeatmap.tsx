"use client";

/**
 * Mapa de calor de permisos efectius: files = funcionalitats (agrupades per
 * àrea), columnes = el que calgui (àmbits d'un membre, o membres de l'equip).
 * Genèric: rep les cel·les ja resoltes. A mòbil la primera columna queda
 * fixada i la graella es desplaça horitzontalment.
 */

import { Fragment } from "react";
import { HeatCell, type LevelOption } from "./primitives";

export interface HeatColumn {
  key: string;
  label: string;
  sublabel?: string;
}

export interface HeatRow {
  key: string;
  label: string;
  area: string;
}

export interface HeatCellData {
  level: string;
  override?: "grant" | "deny" | null;
  /** Text del tooltip / motiu curt */
  title?: string;
}

export function EffectiveHeatmap({
  columns,
  rows,
  areas,
  levels,
  cell,
  onCellClick,
  caption,
}: {
  columns: HeatColumn[];
  rows: HeatRow[];
  /** Etiquetes d'àrea per clau, en ordre */
  areas: Array<{ key: string; label: string }>;
  levels: LevelOption[];
  cell: (row: HeatRow, col: HeatColumn) => HeatCellData | null;
  onCellClick?: (row: HeatRow, col: HeatColumn) => void;
  caption: string;
}) {
  const lv = Object.fromEntries(levels.map((l) => [l.key, l]));
  const colW = columns.length > 4 ? 84 : 112;
  return (
    <div className="rounded-card border border-border bg-surface shadow-card overflow-x-auto overscroll-x-contain">
      <table className="w-full border-separate border-spacing-0 text-left">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-[2] bg-background border-b border-border px-12 h-[40px] min-w-[160px] sm:min-w-[220px] text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary">
              Funcionalitat
            </th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className="bg-background border-b border-border px-4 h-[40px] text-center align-middle" style={{ minWidth: colW }}>
                <span className="block text-[11px] font-semibold text-text-primary truncate" title={c.label}>{c.label}</span>
                {c.sublabel && <span className="block text-[10px] text-text-tertiary truncate">{c.sublabel}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {areas.map((a) => {
            const rs = rows.filter((r) => r.area === a.key);
            if (rs.length === 0) return null;
            return (
              <Fragment key={a.key}>
                <tr>
                  <th scope="colgroup" colSpan={columns.length + 1} className="sticky left-0 bg-surface px-12 pt-12 pb-4 text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary text-left">
                    {a.label}
                  </th>
                </tr>
                {rs.map((r) => (
                  <tr key={r.key} className="group">
                    <th scope="row" className="sticky left-0 z-[1] bg-surface group-hover:bg-slate-50 px-12 py-3 text-[12px] font-medium text-text-primary border-b border-border/60 transition-colors motion-reduce:transition-none">
                      <span className="block truncate max-w-[200px] sm:max-w-[280px]" title={r.label}>{r.label}</span>
                    </th>
                    {columns.map((c) => {
                      const d = cell(r, c);
                      const l = d ? lv[d.level] : undefined;
                      return (
                        <td key={c.key} className="px-3 py-3 border-b border-border/60 group-hover:bg-slate-50 transition-colors motion-reduce:transition-none">
                          {d && l ? (
                            <HeatCell
                              label={l.label}
                              rank={l.rank}
                              total={levels.length}
                              override={d.override}
                              title={d.title ?? `${r.label} · ${c.label}: ${l.label}`}
                              onClick={onCellClick ? () => onCellClick(r, c) : undefined}
                              compact
                            />
                          ) : (
                            <span className="flex items-center justify-center h-[26px] text-[11px] text-slate-300" aria-label="No aplicable">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
