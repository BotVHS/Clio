"use client";

/**
 * Menú d'accions d'un membre del consistori. Els editors hi tenen edició,
 * historial, canvi de grup, relleu i correcció d'atribucions; la resta, un botó
 * per veure'n l'historial.
 */

import { History, LogOut, MoreHorizontal, Pencil, Shuffle, Wand2 } from "lucide-react";
import { IconButton, MenuItem, Popover } from "@/components/municipi/tauler/ui";
import type { Regidor } from "@/lib/municipi-grups";

export interface AccionsMembre {
  editaRegidor: (r: Regidor) => void;
  historial: (r: Regidor) => void;
  relleu: (r: Regidor) => void;
  canviGrup: (r: Regidor) => void;
  reatribuir: (r: Regidor | null) => void;
}

export function MembreAccions({
  regidor,
  potEditar,
  accions,
  antic = false,
  className = "",
}: {
  regidor: Regidor;
  potEditar: boolean;
  accions: AccionsMembre;
  /** Ja no té l'acta: no s'hi poden fer relleus ni canvis de grup */
  antic?: boolean;
  className?: string;
}) {
  if (!potEditar)
    return (
      <IconButton label={`Historial de ${regidor.nom}`} onClick={() => accions.historial(regidor)} size={32} className={className}>
        <History size={14} />
      </IconButton>
    );
  return (
    <div className={className}>
      <Popover
        align="right"
        width={240}
        trigger={(open, toggle) => (
          <IconButton label={`Accions de ${regidor.nom}`} onClick={toggle} size={32} aria-haspopup="menu" aria-expanded={open}>
            <MoreHorizontal size={16} />
          </IconButton>
        )}
      >
        {(close) => {
          const fes = (fn: () => void) => () => {
            close();
            fn();
          };
          return (
            <div role="menu" aria-label={`Accions de ${regidor.nom}`}>
              <MenuItem role="menuitem" onClick={fes(() => accions.editaRegidor(regidor))} className="min-h-[36px]">
                <Pencil size={13} aria-hidden className="text-text-tertiary" /> Edita les dades
              </MenuItem>
              <MenuItem role="menuitem" onClick={fes(() => accions.historial(regidor))} className="min-h-[36px]">
                <History size={13} aria-hidden className="text-text-tertiary" /> Historial
              </MenuItem>
              {!antic && (
                <>
                  <div className="my-4 border-t border-border" role="separator" />
                  <MenuItem role="menuitem" onClick={fes(() => accions.canviGrup(regidor))} className="min-h-[36px]">
                    <Shuffle size={13} aria-hidden className="text-text-tertiary" /> Canvia de grup o no adscrit
                  </MenuItem>
                  <MenuItem role="menuitem" onClick={fes(() => accions.relleu(regidor))} className="min-h-[36px]">
                    <LogOut size={13} aria-hidden className="text-text-tertiary" /> Deixa l&apos;acta (relleu)
                  </MenuItem>
                </>
              )}
              <div className="my-4 border-t border-border" role="separator" />
              <MenuItem role="menuitem" onClick={fes(() => accions.reatribuir(regidor))} className="min-h-[36px]">
                <Wand2 size={13} aria-hidden className="text-text-tertiary" /> Corregeix atribucions
              </MenuItem>
            </div>
          );
        }}
      </Popover>
    </div>
  );
}
