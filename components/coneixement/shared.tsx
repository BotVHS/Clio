import { CheckCircle2, XCircle, Loader2, Clock } from "lucide-react";

export type TipusDoc = "PROGRAMA_ELECTORAL" | "PROGRAMA_MARC" | "NOTA_PREMSA" | "ALTRE";
export type EstatDoc = "NO_PROCESSAT" | "PROCESSANT" | "PROCESSAT" | "ERROR";
export type PasDoc = "EXTRAENT_TEXT" | "OCR" | "INTERPRETANT" | "GENERANT_EMBEDDINGS" | null;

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

interface ProcessProgress {
  percent: number;
  label: string;
  done: boolean;
}

const PAS_INFO: Record<Exclude<PasDoc, null>, { percent: number; label: string }> = {
  EXTRAENT_TEXT: { percent: 20, label: "Extraient text..." },
  OCR: { percent: 45, label: "Fent OCR..." },
  INTERPRETANT: { percent: 70, label: "Interpretant..." },
  GENERANT_EMBEDDINGS: { percent: 90, label: "Generant embeddings..." },
};

/** Percentatge i descripció a mostrar per a un document en curs de processament. */
export function processProgress(estat: EstatDoc, pas: PasDoc): ProcessProgress {
  if (estat === "PROCESSAT") return { percent: 100, label: "Completat", done: true };
  if (estat === "ERROR") return { percent: 100, label: "Error", done: true };
  if (pas && PAS_INFO[pas]) return { ...PAS_INFO[pas], done: false };
  if (estat === "PROCESSANT") return { percent: 10, label: "Processant...", done: false };
  return { percent: 2, label: "En cua...", done: false };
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
