import { CheckCircle2, XCircle, Loader2, Clock } from "lucide-react";

export type TipusDoc = "PROGRAMA_ELECTORAL" | "PROGRAMA_MARC" | "NOTA_PREMSA" | "ALTRE";
export type EstatDoc = "NO_PROCESSAT" | "PROCESSANT" | "PROCESSAT" | "ERROR";

export const TIPUS_LABEL: Record<TipusDoc, string> = {
  PROGRAMA_ELECTORAL: "Programa electoral",
  PROGRAMA_MARC: "Programa marc",
  NOTA_PREMSA: "Nota de premsa",
  ALTRE: "Altre",
};

export function formatSize(bytes: string): string {
  const n = Number(bytes);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function EstatBadge({ estat, error }: { estat: EstatDoc; error?: string | null }) {
  if (estat === "PROCESSAT") {
    return <span className="flex items-center gap-4 text-[11px] text-green-600"><CheckCircle2 size={12} /> Processat</span>;
  }
  if (estat === "ERROR") {
    return <span className="flex items-center gap-4 text-[11px] text-red-500" title={error ?? undefined}><XCircle size={12} /> Error</span>;
  }
  if (estat === "PROCESSANT") {
    return <span className="flex items-center gap-4 text-[11px] text-amber-600"><Loader2 size={12} className="animate-spin" /> Processant</span>;
  }
  return <span className="flex items-center gap-4 text-[11px] text-text-tertiary"><Clock size={12} /> Pendent</span>;
}
