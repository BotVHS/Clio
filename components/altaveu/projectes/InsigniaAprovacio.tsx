"use client";

/**
 * G2 · Insígnia d'estat de revisió d'un projecte (llista de projectes): només
 * text gris, i un punt quan demana atenció (canvis demanats). Sense res per a
 * ESBORRANY ni ARXIVAT (revisio-ui §2.6: silenci per defecte).
 */

import { ETIQUETA_ESTAT } from "@/lib/altaveu/colaboracio/regles";

export function etiquetaRevisio(estat: string): string | null {
  return estat === "EN_REVISIO" || estat === "CANVIS_DEMANATS" || estat === "APROVAT" ? ETIQUETA_ESTAT[estat] : null;
}

export function InsigniaAprovacio({ estat }: { estat: string }) {
  const t = etiquetaRevisio(estat);
  if (!t) return null;
  return (
    <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary whitespace-nowrap" title="Estat de revisió">
      {estat === "CANVIS_DEMANATS" && <span className="w-[6px] h-[6px] rounded-full bg-amber-500" aria-hidden />}
      {t}
    </span>
  );
}
