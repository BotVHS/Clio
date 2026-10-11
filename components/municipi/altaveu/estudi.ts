/**
 * Paleta del «mode estudi» fosc de l'editor (docs/altaveu/disseny.md §1.2).
 * Constants de classes per no repetir cadenes llargues.
 */

export const ESTUDI = {
  app: "bg-slate-950 text-slate-100",
  panell: "bg-slate-900",
  elevat: "bg-slate-800",
  vora: "border-slate-800",
  voraControl: "border-slate-700 hover:border-slate-600",
  text: "text-slate-100",
  text2: "text-slate-400",
  text3: "text-slate-500",
  hover: "hover:bg-white/5",
  actiu: "bg-white/10 text-white",
  focus: "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900",
  botoPrimari:
    "inline-flex items-center justify-center gap-6 rounded-small bg-brand text-white font-semibold ring-1 ring-inset ring-white/15 hover:bg-[#1a5d99] disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
  botoSecundari:
    "inline-flex items-center justify-center gap-6 rounded-small bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
  botoFantasma:
    "inline-flex items-center justify-center gap-6 rounded-small text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
  icona:
    "inline-flex items-center justify-center shrink-0 rounded-small text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400",
  camp: "w-full h-[34px] bg-slate-800 border border-slate-700 rounded-small px-10 text-[13px] text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400 focus:ring-[3px] focus:ring-sky-400/20 disabled:opacity-50",
  etiqueta: "block text-[11px] font-semibold text-slate-400 mb-5",
  seccio: "text-[10px] font-bold uppercase tracking-[1.5px] text-slate-400",
  error: "bg-red-500/10 border border-red-500/30 text-red-300",
  exit: "bg-emerald-500/10 border border-emerald-500/30 text-emerald-300",
  avis: "bg-amber-500/10 border border-amber-500/30 text-amber-200",
  curs: "bg-indigo-500/10 border border-indigo-400/30 text-indigo-200",
  ombra: "shadow-[0_8px_30px_rgba(0,0,0,0.5)]",
  ratllat: "bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.05)_0_6px,transparent_6px_12px)]",
} as const;
