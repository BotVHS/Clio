"use client";

import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { categoriaAcordInfo } from "@/lib/municipi-juntes";

/** Classes completes per color (Tailwind no pot generar-les dinàmicament). */
const COLOR: Record<string, string> = {
  slate: "bg-slate-100 text-slate-700 border-slate-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  sky: "bg-sky-50 text-sky-700 border-sky-200",
  violet: "bg-violet-50 text-violet-700 border-violet-200",
  pink: "bg-pink-50 text-pink-700 border-pink-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  teal: "bg-teal-50 text-teal-700 border-teal-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  orange: "bg-orange-50 text-orange-700 border-orange-200",
  cyan: "bg-cyan-50 text-cyan-700 border-cyan-200",
  lime: "bg-lime-50 text-lime-800 border-lime-200",
  red: "bg-red-50 text-red-700 border-red-200",
  gray: "bg-gray-100 text-gray-700 border-gray-200",
};

export function ChipCategoria({ id, n, actiu, petit }: { id: string | null; n?: number; actiu?: boolean; petit?: boolean }) {
  const c = categoriaAcordInfo(id);
  return (
    <span className={`inline-flex items-center gap-4 rounded-pill border font-medium whitespace-nowrap ${petit ? "text-[10px] px-6 py-[1px]" : "text-[12px] px-10 h-[26px]"} ${COLOR[c.color] ?? COLOR.gray} ${actiu ? "ring-2 ring-brand/40" : ""}`}>
      {c.label}
      {n != null && <span className="font-bold tabular-nums">{n}</span>}
    </span>
  );
}

export function EstatIaJunta({ estat }: { estat: string | null }) {
  if (estat === "COMPLETAT")
    return (
      <span className="inline-flex items-center gap-4 text-[10px] font-semibold px-7 py-[2px] rounded-pill bg-emerald-50 text-emerald-700" title="Analitzada amb IA">
        <CheckCircle2 size={10} aria-hidden /> IA
      </span>
    );
  if (estat === "PENDENT" || estat === "PROCESSANT")
    return (
      <span className="inline-flex items-center gap-4 text-[10px] font-semibold px-7 py-[2px] rounded-pill bg-sky-50 text-sky-700">
        <Loader2 size={10} className="animate-spin" aria-hidden /> Analitzant
      </span>
    );
  if (estat === "ERROR")
    return (
      <span className="inline-flex items-center gap-4 text-[10px] font-semibold px-7 py-[2px] rounded-pill bg-red-50 text-red-700">
        <AlertTriangle size={10} aria-hidden /> Error IA
      </span>
    );
  return (
    <span className="inline-flex items-center gap-4 text-[10px] font-semibold px-7 py-[2px] rounded-pill bg-slate-100 text-slate-600" title="Sense anàlisi IA">
      <Sparkles size={10} aria-hidden /> Sense IA
    </span>
  );
}

export function Rellevancia({ valor }: { valor: number | null }) {
  if (!valor) return null;
  return (
    <span className="inline-flex items-center gap-[2px]" title={`Rellevància ${valor}/5`} aria-label={`Rellevància ${valor} de 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`w-[5px] h-[10px] rounded-[1px] ${i <= valor ? (valor >= 4 ? "bg-rose-500" : valor >= 3 ? "bg-amber-500" : "bg-slate-400") : "bg-slate-200"}`} />
      ))}
    </span>
  );
}
