/**
 * Col·lecció d'adhesius animats Lottie inclosa (E3): obra pròpia, CC0
 * (./coleccio/LICENSE). Es reprodueixen amb ./reproductor.ts al navegador i al
 * servidor. Els actius LOTTIE pujats (VideoActiu) s'hi afegeixen a la galeria.
 */

import atencio from "./coleccio/atencio.json";
import confeti from "./coleccio/confeti.json";
import cor from "./coleccio/cor.json";
import enDirecte from "./coleccio/en-directe.json";
import estrella from "./coleccio/estrella.json";
import fet from "./coleccio/fet.json";
import fletxa from "./coleccio/fletxa.json";
import no from "./coleccio/no.json";
import urna from "./coleccio/urna.json";
import type { AnimacioLottie } from "./tipus";

export interface EntradaColeccioLottie {
  id: string;
  nom: string;
  /** reprodueix en bucle per defecte */
  bucle: boolean;
  anim: AnimacioLottie;
  llicencia: "CC0-1.0";
  autoria: string;
}

const AUTORIA = "Altaveu (obra pròpia)";

export const COLECCIO_LOTTIE: EntradaColeccioLottie[] = [
  { id: "fet", nom: "Fet", bucle: false, anim: fet as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "no", nom: "No", bucle: false, anim: no as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "cor", nom: "Cor", bucle: true, anim: cor as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "estrella", nom: "Estrella", bucle: false, anim: estrella as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "fletxa", nom: "Fletxa", bucle: true, anim: fletxa as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "atencio", nom: "Atenció", bucle: false, anim: atencio as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "en-directe", nom: "En directe", bucle: true, anim: enDirecte as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "urna", nom: "Urna", bucle: false, anim: urna as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
  { id: "confeti", nom: "Confeti", bucle: true, anim: confeti as unknown as AnimacioLottie, llicencia: "CC0-1.0", autoria: AUTORIA },
];

export function lottieDeColeccio(id: string): EntradaColeccioLottie | undefined {
  return COLECCIO_LOTTIE.find((x) => x.id === id);
}
