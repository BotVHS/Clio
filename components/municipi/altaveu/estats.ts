/**
 * Model visual comú dels estats d'un clip d'Altaveu (cua, biblioteca, editor).
 * Vegeu docs/altaveu/disseny.md §3. Combina l'estat del clip (preparació) amb
 * el de les seves exportacions (render) en un sol «estat visual».
 */

import { AlertTriangle, Archive, Ban, CheckCircle2, Clock, Loader2, Scissors, type LucideIcon } from "lucide-react";
import { clipActiu, exportActiu, type ClipResum, type ExportResum } from "@/lib/altaveu";

export type EstatVisual =
  | "PENDENT"
  | "DESCARREGANT"
  | "PREPARANT"
  | "AMPLIANT"
  | "LLEST"
  | "RENDERITZANT"
  | "EXPORTAT"
  | "ERROR"
  | "ERROR_EXPORT"
  | "CANCELLAT"
  | "ARXIVAT";

export interface EstatMeta {
  label: string;
  /** Badge sobre fons clar */
  cls: string;
  /** Badge al mode estudi fosc */
  clsFosc: string;
  icon: LucideIcon;
  spin?: boolean;
  /** Classe de la barra de progrés */
  bar: string;
  /** Grup per als filtres de la cua */
  grup: "curs" | "editar" | "exportats" | "error" | "altres";
}

export const ESTAT_META: Record<EstatVisual, EstatMeta> = {
  PENDENT: { label: "A la cua", cls: "bg-slate-100 text-slate-600 border-slate-200", clsFosc: "bg-white/5 text-slate-300 border-white/10", icon: Clock, bar: "bg-slate-400", grup: "curs" },
  DESCARREGANT: { label: "Descarregant", cls: "bg-sky-50 text-sky-700 border-sky-200", clsFosc: "bg-sky-500/10 text-sky-200 border-sky-400/30", icon: Loader2, spin: true, bar: "bg-sky-500", grup: "curs" },
  PREPARANT: { label: "Preparant", cls: "bg-sky-50 text-sky-700 border-sky-200", clsFosc: "bg-sky-500/10 text-sky-200 border-sky-400/30", icon: Loader2, spin: true, bar: "bg-sky-500", grup: "curs" },
  AMPLIANT: { label: "Ampliant la font", cls: "bg-sky-50 text-sky-700 border-sky-200", clsFosc: "bg-sky-500/10 text-sky-200 border-sky-400/30", icon: Loader2, spin: true, bar: "bg-sky-500", grup: "curs" },
  LLEST: { label: "Llest per editar", cls: "bg-brand-light text-brand border-brand/20", clsFosc: "bg-sky-500/10 text-sky-200 border-sky-400/30", icon: Scissors, bar: "bg-brand", grup: "editar" },
  RENDERITZANT: { label: "Renderitzant", cls: "bg-indigo-50 text-indigo-700 border-indigo-200", clsFosc: "bg-indigo-500/10 text-indigo-200 border-indigo-400/30", icon: Loader2, spin: true, bar: "bg-indigo-500", grup: "curs" },
  EXPORTAT: { label: "Exportat", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", clsFosc: "bg-emerald-500/10 text-emerald-200 border-emerald-400/30", icon: CheckCircle2, bar: "bg-emerald-500", grup: "exportats" },
  ERROR: { label: "Error", cls: "bg-red-50 text-red-700 border-red-200", clsFosc: "bg-red-500/10 text-red-200 border-red-400/30", icon: AlertTriangle, bar: "bg-red-500", grup: "error" },
  ERROR_EXPORT: { label: "Error d'exportació", cls: "bg-red-50 text-red-700 border-red-200", clsFosc: "bg-red-500/10 text-red-200 border-red-400/30", icon: AlertTriangle, bar: "bg-red-500", grup: "error" },
  CANCELLAT: { label: "Cancel·lat", cls: "bg-slate-100 text-slate-600 border-slate-200", clsFosc: "bg-white/5 text-slate-300 border-white/10", icon: Ban, bar: "bg-slate-400", grup: "altres" },
  ARXIVAT: { label: "Arxivat", cls: "bg-slate-100 text-slate-600 border-slate-200", clsFosc: "bg-white/5 text-slate-300 border-white/10", icon: Archive, bar: "bg-slate-400", grup: "altres" },
};

export interface EstatClip {
  estat: EstatVisual;
  meta: EstatMeta;
  /** 0-100 (només si és en curs) */
  progres: number;
  /** Fase en paraules */
  fase: string | null;
  error: string | null;
  actiu: boolean;
  /** Exportacions en curs */
  renders: ExportResum[];
  /** Exportacions completades */
  completades: ExportResum[];
  /** Alguna exportació completada ha quedat desactualitzada */
  desactualitzat: boolean;
}

/** Estat visual d'un clip (preparació + exportacions). */
export function estatClip(c: Pick<ClipResum, "estat" | "progres" | "fase" | "error" | "posicioCua" | "exportacions">): EstatClip {
  const renders = c.exportacions.filter((e) => exportActiu(e.estat));
  const completades = c.exportacions.filter((e) => e.estat === "COMPLETAT");
  const errors = c.exportacions.filter((e) => e.estat === "ERROR");
  const desactualitzat = completades.some((e) => e.desactualitzada);
  const base = { renders, completades, desactualitzat };
  if (clipActiu(c.estat)) {
    const estat = c.estat as EstatVisual;
    const fase = c.fase || (c.estat === "PENDENT" ? `Esperant torn${c.posicioCua ? ` · posició ${c.posicioCua}` : ""}` : null);
    return { ...base, estat, meta: ESTAT_META[estat], progres: c.progres, fase, error: null, actiu: true };
  }
  if (c.estat === "LLEST") {
    if (renders.length) {
      const progres = renders.reduce((s, e) => s + (e.estat === "PENDENT" ? 0 : e.progres), 0) / renders.length;
      const r = renders.find((e) => e.estat === "RENDERITZANT") ?? renders[0];
      const fase = r.fase || (r.estat === "PENDENT" ? `${r.format} a la cua` : `Renderitzant ${r.format}`);
      return { ...base, estat: "RENDERITZANT", meta: ESTAT_META.RENDERITZANT, progres, fase, error: null, actiu: true };
    }
    if (completades.length) return { ...base, estat: "EXPORTAT", meta: ESTAT_META.EXPORTAT, progres: 100, fase: null, error: null, actiu: false };
    if (errors.length) {
      const e = errors[0];
      return { ...base, estat: "ERROR_EXPORT", meta: ESTAT_META.ERROR_EXPORT, progres: e.progres, fase: null, error: e.error || `No s'ha pogut renderitzar el ${e.format}.`, actiu: false };
    }
    return { ...base, estat: "LLEST", meta: ESTAT_META.LLEST, progres: 100, fase: null, error: null, actiu: false };
  }
  const estat = c.estat as EstatVisual;
  return { ...base, estat, meta: ESTAT_META[estat] ?? ESTAT_META.ERROR, progres: c.progres, fase: null, error: c.estat === "ERROR" ? c.error || "No s'ha pogut preparar el vídeo." : null, actiu: false };
}

export const EXPORT_META: Record<ExportResum["estat"], { cls: string; clsFosc: string; bar: string }> = {
  PENDENT: { cls: "bg-slate-100 text-slate-600 border-slate-200", clsFosc: "bg-white/5 text-slate-300 border-white/10", bar: "bg-slate-400" },
  RENDERITZANT: { cls: "bg-indigo-50 text-indigo-700 border-indigo-200", clsFosc: "bg-indigo-500/10 text-indigo-200 border-indigo-400/30", bar: "bg-indigo-400" },
  COMPLETAT: { cls: "bg-emerald-50 text-emerald-700 border-emerald-200", clsFosc: "bg-emerald-500/10 text-emerald-200 border-emerald-400/30", bar: "bg-emerald-500" },
  ERROR: { cls: "bg-red-50 text-red-700 border-red-200", clsFosc: "bg-red-500/10 text-red-200 border-red-400/30", bar: "bg-red-500" },
  CANCELLAT: { cls: "bg-slate-100 text-slate-600 border-slate-200", clsFosc: "bg-white/5 text-slate-300 border-white/10", bar: "bg-slate-400" },
};

/** «Marta Puig — «Aquest pressupost…»» o, si no n'hi ha, un títol a partir del ple. */
export function titolClip(c: Pick<ClipResum, "titol" | "regidor" | "ple">): string {
  if (c.titol?.trim()) return c.titol.trim();
  if (c.regidor) return `${c.regidor.nom} — ${c.ple.titol ?? "ple"}`;
  return c.ple.titol ? `Clip de ${c.ple.titol}` : "Clip sense títol";
}

/** Durada recomanada per a xarxes. */
export function valoracioDurada(s: number): { text: string; to: "ok" | "avis" | "error" } {
  if (s < 3) return { text: "Massa curt", to: "error" };
  if (s > 90) return { text: "Llarg per a xarxes: prova de deixar-lo per sota de 90 s", to: "avis" };
  return { text: "Bona durada per a Reels i Shorts", to: "ok" };
}
