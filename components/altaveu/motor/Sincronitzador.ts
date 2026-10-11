/**
 * Sincronitzador de diversos `<video>`/`<audio>` amb el rellotge mestre
 * (docs/altaveu/v2-pla.md §10.1).
 *
 * A cada fotograma, per a cada clip de mitjà amb font:
 *   - temps esperat del fitxer = tRecurs − recurs.fitxerOffset;
 *   - reproduint: si la deriva > 1,5 fotogrames, corregeix amb playbackRate
 *     ±5 % (< 0,3 s) o amb un seek (≥ 0,3 s);
 *   - en pausa o scrub: pausa i seek si la diferència és de més de mig fotograma;
 *   - clips que encara no han començat: en pausa i posicionats a l'entrada.
 * A mòbil, màxim 2 descodificadors de VÍDEO reproduint alhora (la resta, en
 * pausa al fotograma més proper: «capes simplificades»). Els `<audio>` no hi
 * compten: abans, una música sota dues capes de vídeo quedava en pausa
 * («es veu però no es sent»).
 *
 * Seeks en reproducció: mai no se n'encua un altre mentre l'element encara
 * busca, i s'apunta una mica endavant (latència de l'últim seek): si no, un
 * fitxer lent de buscar perseguia el capçal per sempre (fotogrames a salts i
 * l'àudio sense arrencar mai).
 */

import type { Edicio } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { fiClip, tRecursDe } from "@/lib/altaveu/temps";
import { velocitatInstantania } from "@/lib/altaveu/muntatge/rampa";
import { mapaClips, type FontMedia } from "./GestorMedia";

export interface EstatSincronia {
  /** algun clip actiu encara no té el fotograma a punt (es mostra l'anterior) */
  esperant: boolean;
  /** s'han simplificat capes per límit de descodificadors */
  simplificat: boolean;
}

export class Sincronitzador {
  constructor(private maxReproduint: number) {}

  sincronitza(
    e: Edicio,
    fonts: Array<{ clipId: string; recursId: string; font: FontMedia }>,
    recursos: Map<string, RecursMeta>,
    t: number,
    reproduint: boolean,
    rate: number,
    salt: boolean,
  ): EstatSincronia {
    const clips = mapaClips(e);
    const fps = e.fps || 30;
    const frame = 1 / fps;
    let enMarxa = 0;
    let esperant = false;
    let simplificat = false;

    // Primer els actius de la principal i superposicions (prioritat per ordre d'aparició)
    const ordenades = fonts.slice().sort((a, b) => {
      const ca = clips.get(a.clipId);
      const cb = clips.get(b.clipId);
      return (ca?.inici ?? 0) - (cb?.inici ?? 0);
    });

    for (const { clipId, recursId, font } of ordenades) {
      const c = clips.get(clipId);
      if (!c || font.error) continue;
      const offset = recursos.get(recursId)?.fitxerOffset ?? 0;
      if (c.tipus === "fotograma") {
        font.pause();
        const esperat = c.tRecurs - offset;
        if (Math.abs(font.temps - esperat) > frame / 2) font.seek(esperat);
        continue;
      }
      if (c.tipus !== "video" && c.tipus !== "audio") continue;
      const actiu = t >= c.inici && t < fiClip(c);
      const tRef = actiu ? t : c.inici;
      const esperat = tRecursDe(c, tRef) - offset;
      // v3 (C1, P3): amb rampa, la velocitat instantània de la corba
      const velocitat = velocitatInstantania(c, tRef) * rate;
      if (actiu && c.revers) {
        // v3 (C2, P3): un <video> no es reprodueix enrere: es mostra a salts (l'exportació és fluida)
        font.pause();
        if (Math.abs(font.temps - esperat) > frame / 2) font.seek(esperat);
        if (!font.llest && !reproduint) esperant = true;
        continue;
      }
      if (!actiu) {
        font.pause();
        if (Math.abs(font.temps - esperat) > frame / 2) font.seek(esperat);
        continue;
      }
      const esAudio = font.tipus === "audio";
      const potReproduir = reproduint && rate > 0 && (esAudio || enMarxa < this.maxReproduint);
      if (!potReproduir) {
        if (reproduint && rate > 0) simplificat = true;
        font.pause();
        if (Math.abs(font.temps - esperat) > frame / 2) font.seek(esperat);
        if (!font.llest) esperant = true;
        continue;
      }
      if (!esAudio) enMarxa++;
      const deriva = font.temps - esperat;
      if (font.cercant && !salt) {
        // Seek en curs: deixa'l acabar (no l'encalcis a cada fotograma)
        font.play(velocitat);
      } else if (salt || Math.abs(deriva) >= 0.3) {
        font.seek(esperat + (salt ? 0 : Math.min(0.5, font.latenciaSeek ?? 0) * Math.max(0, velocitat)));
        font.play(velocitat);
      } else if (Math.abs(deriva) > 1.5 * frame) {
        // Correcció suau: si va endavant, alenteix; si va endarrere, accelera
        font.play(velocitat * (deriva > 0 ? 0.95 : 1.05));
      } else {
        font.play(velocitat);
      }
      if (!font.llest) esperant = true;
    }
    return { esperant, simplificat };
  }
}
