/**
 * Transcripció amb IA dels vídeos del Parlament — estats i etiquetes (fitxer
 * pur i lleuger, importable des del client). La resta de la part pura és a
 * lib/parlament-transcripcio-ia-core.ts, que el reexporta.
 */

export const IA_ESTATS = ["PENDENT", "EXTRAIENT", "ENVIAT", "TRANSCRIVINT", "COMPLETAT", "ERROR", "CANCELLAT"] as const;
export type IaEstat = (typeof IA_ESTATS)[number];
export const IA_ESTATS_ACTIUS: readonly IaEstat[] = ["PENDENT", "EXTRAIENT", "ENVIAT", "TRANSCRIVINT"];

export const IA_ESTAT_LABEL: Record<IaEstat, string> = {
  PENDENT: "A la cua",
  EXTRAIENT: "Extraient l'àudio",
  ENVIAT: "Esperant GPU",
  TRANSCRIVINT: "Transcrivint",
  COMPLETAT: "Transcrit amb IA",
  ERROR: "Error",
  CANCELLAT: "Cancel·lat",
};

export function esEstatIa(v: unknown): v is IaEstat {
  return typeof v === "string" && (IA_ESTATS as readonly string[]).includes(v);
}

export function esActiu(estat: string): boolean {
  return (IA_ESTATS_ACTIUS as readonly string[]).includes(estat);
}

/** «SPEAKER_03» → «Parlant 4» */
export function nomParlantIa(speaker: string | null): string {
  if (!speaker) return "Parlant desconegut";
  const m = speaker.match(/(\d+)$/);
  return m ? `Parlant ${parseInt(m[1], 10) + 1}` : speaker;
}

