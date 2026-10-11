/**
 * B4/B10 · Actius de color (VideoActiu): convencions compartides per l'API, el
 * render i l'editor. Pur.
 */

export const ID_ACTIU = /^[A-Za-z0-9_-]{1,64}$/;

/** Fitxer d'una LUT pujada (relatiu a DRIVE_ROOT_PATH) */
export function camiRelatiuLut(actiuId: string): string {
  if (!ID_ACTIU.test(actiuId)) throw new Error("Id d'actiu no vàlid");
  return `altaveu/actius/${actiuId}/lut.cube`;
}

/** URL del fitxer d'un actiu (navegador) */
export function urlFitxerActiu(actiuId: string): string {
  return `/api/altaveu/actius/${encodeURIComponent(actiuId)}/fitxer`;
}

/** Dades d'un predefinit de color d'usuari (VideoActiu PREDEFINIT_COLOR) i del porta-retalls d'atributs (ATRIBUTS) */
export interface DadesPredefinitColor {
  efectes: Array<{ efecte: string; params: Record<string, number | string | boolean>; actiu?: boolean }>;
}
