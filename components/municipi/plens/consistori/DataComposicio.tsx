"use client";

/**
 * Selector «Composició a data: avui ▾». Tria un dia lliure o salta a abans /
 * després d'un dels canvis registrats.
 */

import { useId } from "react";
import { CalendarDays, ChevronDown, RotateCcw } from "lucide-react";
import { MenuItem, MenuLabel, Popover, controlCls } from "@/components/municipi/tauler/ui";
import { esDiaValid, formatDia, type CanviConsistori } from "./model";

function resumCanvi(c: CanviConsistori): string {
  if (c.tipus === "relleu") return `${c.sortint?.nom ?? "Relleu"} → ${c.entrant.nom}`;
  if (c.tipus === "baixa") return `Baixa de ${c.sortint.nom}`;
  return `${c.regidor.nom} canvia de grup`;
}

export function DataComposicio({
  dia,
  avui,
  onChange,
  canvis,
}: {
  /** "" = avui */
  dia: string;
  avui: string;
  onChange: (dia: string) => void;
  canvis: CanviConsistori[];
}) {
  const inputId = useId();
  const esAvui = !dia || dia === avui;
  return (
    <Popover
      align="left"
      width={300}
      trigger={(open, toggle) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="dialog"
          className={`inline-flex items-center gap-6 h-[36px] px-12 rounded-small border text-[13px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
            esAvui ? "bg-surface border-border text-text-secondary hover:border-slate-300 hover:text-text-primary" : "bg-brand-light border-brand/30 text-brand"
          }`}
        >
          <CalendarDays size={14} aria-hidden />
          <span>Composició a data:</span>
          <strong className={`font-semibold ${esAvui ? "text-text-primary" : ""}`}>{esAvui ? "avui" : formatDia(dia)}</strong>
          <ChevronDown size={13} aria-hidden className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    >
      {(close) => (
        <div role="dialog" aria-label="Tria la data de la composició" className="space-y-8">
          <div className="px-6 pt-4">
            <label htmlFor={inputId} className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">
              Dia
            </label>
            <input
              id={inputId}
              type="date"
              value={dia || avui}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) onChange("");
                else if (esDiaValid(v)) onChange(v === avui ? "" : v);
              }}
              className={controlCls}
            />
          </div>
          <MenuItem
            disabled={esAvui}
            onClick={() => {
              onChange("");
              close();
            }}
            className="min-h-[36px]"
          >
            <RotateCcw size={13} aria-hidden className="text-text-tertiary" /> Torna a avui
          </MenuItem>
          {canvis.length > 0 && (
            <div className="border-t border-border pt-6">
              <MenuLabel>Just després d&apos;un canvi</MenuLabel>
              <div className="max-h-[220px] overflow-y-auto">
                {canvis.slice(0, 12).map((c) => (
                  <MenuItem
                    key={c.key}
                    selected={dia === c.dia}
                    onClick={() => {
                      onChange(c.dia === avui ? "" : c.dia);
                      close();
                    }}
                    className="min-h-[36px]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] text-text-tertiary tabular-nums">{formatDia(c.dia)}</span>
                      <span className="block truncate">{resumCanvi(c)}</span>
                    </span>
                  </MenuItem>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}
