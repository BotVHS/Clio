"use client";

/**
 * Peces compartides dels diàlegs de canvis al consistori: avisos d'error i de
 * resultat, selector de grup amb «No adscrit/a» i «Sense grup», selector de
 * regidor agrupat i franja de color d'un grup.
 */

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { GRUP_NO_ADSCRIT, type Regidor } from "@/lib/municipi-grups";
import { controlCls } from "@/components/municipi/tauler/ui";
import type { GrupsIndex } from "../useGrups";
import { formatDia, infoClau, type ClauGrup } from "./model";

export const checkCls = "w-[16px] h-[16px] accent-[#0f4c81] shrink-0";

export function textONull(s: string): string | null {
  const t = s.trim();
  return t ? t : null;
}

export function msgError(e: unknown, def: string): string {
  return e instanceof Error && e.message ? e.message : def;
}

/** Error de validació o de l'API dins d'un formulari (anunciat als lectors de pantalla). */
export function AvisError({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <div role="alert" className="flex items-start gap-8 rounded-small border border-red-200 bg-red-50 px-10 py-8 text-[12px] text-red-800">
      <AlertTriangle size={14} aria-hidden className="shrink-0 mt-[1px]" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

/** Resultat d'una acció (es mostra dins del diàleg abans de tancar-lo). */
export function AvisFet({ titol, children }: { titol: string; children?: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite" className="flex items-start gap-10 rounded-card border border-emerald-200 bg-emerald-50 px-12 py-12 text-emerald-800">
      <CheckCircle2 size={18} aria-hidden className="shrink-0 mt-[1px]" />
      <div className="min-w-0 space-y-4">
        <p className="text-[14px] font-semibold">{titol}</p>
        {children && <div className="text-[13px] leading-relaxed">{children}</div>}
      </div>
    </div>
  );
}

/** Text del resultat d'una reatribució de torns. */
export function textReatribuits(r: { plens: number; segments: number }, a: string, de: string): string {
  if (r.plens === 0) return `No hi havia cap torn de plens anteriors atribuït a ${de}: no s'ha canviat res.`;
  const plens = r.plens === 1 ? "1 ple" : `${r.plens} plens`;
  const segs = r.segments ? ` (${r.segments === 1 ? "1 torn corregit a mà" : `${r.segments} torns corregits a mà`})` : "";
  return `S'han corregit els torns de ${plens}${segs}: ara consten com a intervencions de ${a}.`;
}

/**
 * Selector de destí de grup. Valors: grupId, GRUP_NO_ADSCRIT o "" (sense grup).
 * `senseNoAdscrit` amaga l'opció de no adscrit (p. ex. per a un regidor nou).
 */
export function GrupSelect({
  value,
  onChange,
  index,
  senseNoAdscrit = false,
  id,
  ...rest
}: {
  value: ClauGrup;
  onChange: (v: ClauGrup) => void;
  index: GrupsIndex;
  senseNoAdscrit?: boolean;
  id?: string;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={controlCls} {...rest}>
      <optgroup label="Grups municipals">
        {index.grups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.sigles ? `${g.sigles} · ${g.nom}` : g.nom}
            {g.actiu ? "" : " (inactiu)"}
          </option>
        ))}
      </optgroup>
      <optgroup label="Altres situacions">
        {!senseNoAdscrit && <option value={GRUP_NO_ADSCRIT}>No adscrit/a (ha deixat el grup)</option>}
        <option value="">Sense grup</option>
      </optgroup>
    </select>
  );
}

/** Selector de regidor: primer els que tenen l'acta, després els antics. */
export function RegidorSelect({
  value,
  onChange,
  index,
  excloure = [],
  buit = "Tria una persona…",
  ...rest
}: {
  value: string;
  onChange: (v: string) => void;
  index: GrupsIndex;
  excloure?: string[];
  buit?: string;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange">) {
  const opcions = index.regidors.filter((r) => !excloure.includes(r.id));
  const actuals = opcions.filter((r) => r.actiu && !r.dataBaixa);
  const antics = opcions.filter((r) => !(r.actiu && !r.dataBaixa));
  const etiqueta = (r: Regidor) => {
    const g = infoClau(r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId ?? "", index.grupPerId).curt;
    const baixa = r.dataBaixa ? ` · fins ${formatDia(r.dataBaixa)}` : "";
    return `${r.nom} (${g}${baixa})`;
  };
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={controlCls} {...rest}>
      <option value="">{buit}</option>
      {actuals.length > 0 && (
        <optgroup label="Al consistori">
          {actuals.map((r) => (
            <option key={r.id} value={r.id}>
              {etiqueta(r)}
            </option>
          ))}
        </optgroup>
      )}
      {antics.length > 0 && (
        <optgroup label="Antics o inactius">
          {antics.map((r) => (
            <option key={r.id} value={r.id}>
              {etiqueta(r)}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

/** Quadradet de color + nom curt d'una clau de grup. */
export function ClauChip({ clau, index, className = "" }: { clau: ClauGrup; index: GrupsIndex; className?: string }) {
  const info = infoClau(clau, index.grupPerId);
  return (
    <span className={`inline-flex items-center gap-4 max-w-full text-[12px] font-semibold text-text-secondary ${className}`}>
      <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: info.color }} aria-hidden />
      <span className="truncate">{info.curt}</span>
    </span>
  );
}
