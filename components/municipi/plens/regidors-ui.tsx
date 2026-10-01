"use client";

/**
 * Peces visuals dels regidors i grups municipals, compartides per la pestanya
 * «Grups municipals» i el visor de la transcripció: avatar amb el color del
 * grup, xip del grup i selector de regidor amb cerca.
 */

import { useMemo, useState } from "react";
import { Ban, Check, ChevronDown, RotateCcw, Search, UserRound } from "lucide-react";
import type { GrupMunicipal, Regidor } from "@/lib/municipi-grups";
import { fieldCls, Popover } from "@/components/municipi/tauler/ui";
import type { GrupsIndex } from "./useGrups";

// ─── Colors ──────────────────────────────────────────────────────────────────

export const COLOR_SENSE_GRUP = "#64748b";

/** Color de text llegible (blanc o gairebé negre) sobre un fons #rrggbb. */
export function textSobre(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast amb blanc ≥ 4.5 → text blanc
  return (1.05 / (L + 0.05)) >= 4.5 ? "#ffffff" : "#0d1b2a";
}

export function colorDeGrup(grup: GrupMunicipal | null | undefined): string {
  return grup?.color || COLOR_SENSE_GRUP;
}

export function inicials(nom: string): string {
  const parts = nom
    .trim()
    .split(/\s+/)
    .filter((p) => p && !/^(de|del|dels|la|les|i|el|d'|l')$/i.test(p));
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

// ─── Avatar ──────────────────────────────────────────────────────────────────

export function AvatarRegidor({
  regidor,
  grup,
  size = 32,
  className = "",
}: {
  regidor: Pick<Regidor, "nom" | "foto">;
  grup: GrupMunicipal | null | undefined;
  size?: number;
  className?: string;
}) {
  const [error, setError] = useState(false);
  const color = colorDeGrup(grup);
  const foto = regidor.foto && /^https:\/\//i.test(regidor.foto) && !error ? regidor.foto : null;
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)), backgroundColor: color, color: textSobre(color), boxShadow: foto ? `0 0 0 2px ${color}` : undefined }}
      className={`relative inline-flex items-center justify-center rounded-full font-semibold shrink-0 select-none overflow-hidden ${className}`}
    >
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={foto} alt="" loading="lazy" decoding="async" onError={() => setError(true)} className="absolute inset-0 w-full h-full object-cover" />
      ) : (
        inicials(regidor.nom)
      )}
    </span>
  );
}

// ─── Xip de grup ─────────────────────────────────────────────────────────────

export function GrupChip({ grup, className = "" }: { grup: GrupMunicipal | null | undefined; className?: string }) {
  const color = colorDeGrup(grup);
  return (
    <span className={`inline-flex items-center gap-4 max-w-full text-[11px] font-semibold text-text-secondary ${className}`}>
      <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: color }} aria-hidden />
      <span className="truncate">{grup ? grup.sigles || grup.nom : "Sense grup"}</span>
    </span>
  );
}

// ─── Selector de regidor ─────────────────────────────────────────────────────

/** Valor triat: id de regidor, "" = no identificat, null = treu l'assignació/correcció. */
export type ValorRegidor = string | null;

export interface OpcioEspecial {
  valor: "" | null;
  label: string;
  hint?: string;
}

function plega(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

interface SeccioPicker {
  key: string;
  titol: string;
  color: string;
  regidors: Regidor[];
  antics?: boolean;
}

/** Contingut del selector (llista amb cerca), per posar dins d'un Popover. */
export function RegidorPicker({
  index,
  valor,
  especials = [],
  onTria,
}: {
  index: GrupsIndex;
  /** Valor actual (per marcar-lo); undefined = cap */
  valor?: ValorRegidor;
  especials?: OpcioEspecial[];
  onTria: (v: ValorRegidor) => void;
}) {
  const [q, setQ] = useState("");
  const qq = plega(q.trim());

  const seccions = useMemo<SeccioPicker[]>(() => {
    const coincideix = (r: Regidor) => {
      if (!qq) return true;
      const g = r.grupId ? index.grupPerId.get(r.grupId) : null;
      return plega(`${r.nom} ${r.carrec ?? ""} ${g?.nom ?? ""} ${g?.sigles ?? ""}`).includes(qq);
    };
    const actius = index.regidors.filter((r) => r.actiu && coincideix(r));
    const out: SeccioPicker[] = [];
    for (const g of index.grups) {
      const rs = actius.filter((r) => r.grupId === g.id && r.rol !== "ALTRES");
      if (rs.length) out.push({ key: g.id, titol: g.sigles ? `${g.sigles} · ${g.nom}` : g.nom, color: g.color, regidors: rs });
    }
    const senseGrup = actius.filter((r) => r.rol !== "ALTRES" && (!r.grupId || !index.grupPerId.has(r.grupId)));
    if (senseGrup.length) out.push({ key: "_sense", titol: "Sense grup", color: COLOR_SENSE_GRUP, regidors: senseGrup });
    const altres = actius.filter((r) => r.rol === "ALTRES");
    if (altres.length) out.push({ key: "_altres", titol: "Secretaria i altres", color: COLOR_SENSE_GRUP, regidors: altres });
    const antics = index.regidors.filter((r) => !r.actiu && coincideix(r));
    if (antics.length) out.push({ key: "_antics", titol: "Antics regidors", color: "#cbd5e1", regidors: antics, antics: true });
    return out;
  }, [index, qq]);

  const primer = seccions[0]?.regidors[0];
  const esp = especials.filter((e) => !qq || plega(e.label).includes(qq));

  return (
    <div className="space-y-4">
      <span className="relative flex items-center">
        <Search size={13} className="absolute left-8 text-text-tertiary pointer-events-none" aria-hidden />
        <input
          autoFocus
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && primer) {
              e.preventDefault();
              onTria(primer.id);
            }
          }}
          placeholder="Cerca per nom, càrrec o grup..."
          aria-label="Cerca un regidor"
          className={`${fieldCls} h-[32px] pl-28 text-[12px] [&::-webkit-search-cancel-button]:hidden`}
        />
      </span>
      <div className="max-h-[min(320px,50vh)] overflow-y-auto overscroll-contain -mx-2 px-2" role="listbox" aria-label="Regidors">
        {esp.length > 0 && (
          <div className="pb-4 mb-4 border-b border-border">
            {esp.map((e) => {
              const on = valor === e.valor;
              return (
                <button
                  key={String(e.valor)}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => onTria(e.valor)}
                  className={`w-full flex items-center gap-8 min-h-[32px] px-8 py-4 rounded-small text-left text-[13px] transition-colors ${on ? "bg-brand-light" : "hover:bg-background"}`}
                >
                  <span className="w-[22px] h-[22px] rounded-full bg-background border border-dashed border-slate-300 flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
                    {e.valor === null ? <RotateCcw size={11} /> : <Ban size={11} />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-text-primary">{e.label}</span>
                    {e.hint && <span className="block text-[11px] text-text-tertiary leading-snug">{e.hint}</span>}
                  </span>
                  {on && <Check size={13} className="text-brand shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
        )}
        {seccions.map((s) => (
          <div key={s.key} role="group" aria-label={s.titol} className={s.antics ? "opacity-75" : ""}>
            <p className="flex items-center gap-6 px-8 pt-6 pb-3 text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary">
              <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: s.color }} aria-hidden />
              <span className="truncate">{s.titol}</span>
            </p>
            {s.regidors.map((r) => {
              const on = valor === r.id;
              const g = r.grupId ? index.grupPerId.get(r.grupId) : null;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  onClick={() => onTria(r.id)}
                  className={`w-full flex items-center gap-8 min-h-[34px] px-8 py-4 rounded-small text-left transition-colors ${on ? "bg-brand-light" : "hover:bg-background"}`}
                >
                  <AvatarRegidor regidor={r} grup={g} size={22} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] text-text-primary truncate">{r.nom}</span>
                    {r.carrec && <span className="block text-[11px] text-text-tertiary truncate leading-snug">{r.carrec}</span>}
                  </span>
                  {on && <Check size={13} className="text-brand shrink-0" aria-hidden />}
                </button>
              );
            })}
          </div>
        ))}
        {seccions.length === 0 && esp.length === 0 && (
          <p className="px-8 py-12 text-center text-[12px] text-text-tertiary">{index.regidors.length ? "Cap regidor coincideix" : "Encara no hi ha regidors"}</p>
        )}
      </div>
    </div>
  );
}

/**
 * Botó que obre el selector de regidor. Mostra el regidor triat (avatar i nom)
 * o un text de crida quan no n'hi ha cap.
 */
export function RegidorPickerButton({
  index,
  valor,
  especials,
  onTria,
  placeholder = "Assigna un regidor",
  label,
  align = "right",
  side = "bottom",
  disabled,
  block,
  width = 300,
}: {
  index: GrupsIndex;
  valor: ValorRegidor | undefined;
  especials?: OpcioEspecial[];
  onTria: (v: ValorRegidor) => void;
  placeholder?: string;
  /** Etiqueta accessible del botó */
  label: string;
  align?: "left" | "right";
  side?: "top" | "bottom";
  disabled?: boolean;
  block?: boolean;
  width?: number;
}) {
  const regidor = valor ? index.regidorPerId.get(valor) : undefined;
  const grup = regidor?.grupId ? index.grupPerId.get(regidor.grupId) : null;
  return (
    <Popover
      align={align}
      side={side}
      block={block}
      width={width}
      trigger={(open, toggle) => (
        <button
          type="button"
          onClick={toggle}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}: ${regidor ? regidor.nom : valor === "" ? "no identificat" : "sense assignar"}`}
          className={`inline-flex items-center gap-6 h-[32px] pl-4 pr-6 rounded-small border text-[12px] font-medium max-w-full transition-colors disabled:opacity-50 ${
            block ? "w-full" : ""
          } ${
            regidor
              ? "border-border bg-surface text-text-primary hover:border-slate-300"
              : "border-dashed border-slate-300 bg-background text-text-secondary hover:border-brand/50 hover:text-brand"
          } ${open ? "ring-[3px] ring-brand/15 border-brand/60" : ""}`}
        >
          {regidor ? (
            <AvatarRegidor regidor={regidor} grup={grup} size={22} />
          ) : (
            <span className="w-[22px] h-[22px] rounded-full flex items-center justify-center shrink-0" aria-hidden>
              <UserRound size={13} />
            </span>
          )}
          <span className="truncate flex-1 text-left">{regidor ? regidor.nom : valor === "" ? "No identificat" : placeholder}</span>
          <ChevronDown size={13} className="text-text-tertiary shrink-0" aria-hidden />
        </button>
      )}
    >
      {(close) => (
        <RegidorPicker
          index={index}
          valor={valor}
          especials={especials}
          onTria={(v) => {
            close();
            onTria(v);
          }}
        />
      )}
    </Popover>
  );
}
