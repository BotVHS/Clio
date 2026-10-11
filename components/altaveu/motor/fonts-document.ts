/**
 * Altaveu — paritat de fonts previsualització ↔ render: enllaça una sola vegada
 * public/fonts/altaveu/fonts.css (els mateixos TTF que libass fa servir al
 * servidor) i en força la càrrega. Els llenços no demanen la càrrega d'una
 * @font-face per si sols: sense això el ganxo en «Archivo Black» es pintava amb
 * la font de reserva. Quan acaben de carregar, `loadingdone` (entorn.ts) repinta.
 */

import { FONTS } from "@/lib/altaveu/base";

export const URL_FONTS_ALTAVEU = "/fonts/altaveu/fonts.css";
const ID_LINK = "altaveu-fonts-css";

function carregaCares(doc: Document): void {
  const fonts = doc.fonts;
  if (!fonts || typeof fonts.load !== "function") return;
  for (const f of Object.values(FONTS)) {
    // Tots els pesos inclosos (Inter 400/600/800/900, etc.): `load` resol les cares que coincideixen
    for (const pes of [400, 600, 700, 800, 900]) void fonts.load(`${pes} 16px "${f.familia}"`).catch(() => undefined);
  }
}

/** Idempotent; no fa res fora del navegador. Retorna l'element <link>. */
export function enllacaFontsAltaveu(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): HTMLLinkElement | null {
  if (!doc) return null;
  const existent = doc.getElementById(ID_LINK) as HTMLLinkElement | null;
  if (existent) return existent;
  const link = doc.createElement("link");
  link.id = ID_LINK;
  link.rel = "stylesheet";
  link.href = URL_FONTS_ALTAVEU;
  link.addEventListener("load", () => carregaCares(doc), { once: true });
  doc.head.appendChild(link);
  return link;
}
