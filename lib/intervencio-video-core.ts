/**
 * Fragment del vídeo del ple (o de la comissió) d'una intervenció
 * d'«Activitat parlamentària» — part pura: coincidència de noms i agrupació de
 * les intervencions del vídeo en clips. La part de servidor (BD, permisos,
 * còpia local del Drive) és a lib/intervencio-video.ts.
 */

import { clauNomPersona } from "./parlament-sessions-core";

/** Clip reproduïble d'una intervenció (contracte de la pàgina i de l'API). */
export interface ClipVideoIntervencio {
  /** Estable dins de la resposta */
  id: string;
  /** "mp4": còpia local del Drive (Range); "hls": Canal Parlament */
  tipus: "mp4" | "hls";
  url: string;
  /** HLS del Canal quan `url` és la còpia local (alternativa si el fitxer falla) */
  urlHls: string | null;
  /** Segons relatius a `url` */
  iniciSeg: number;
  fiSeg: number;
  /** Hora de rellotge de l'inici («10:42:05»), si es coneix */
  hora: string | null;
  /** «Pregunta», «Resposta», «Rèplica»… del Canal, sense repeticions */
  tipusCanal: string[];
  titolVideo: string;
  /** AAAA-MM-DD */
  dia: string;
  /** Pàgina del vídeo al Canal Parlament */
  urlCanal: string;
  /** Sessió a l'espai parlamentari de Clio, si l'usuari hi té accés */
  visorUrl: string | null;
  /** D'on surt el rang de temps: intervencions del Canal o transcripció amb IA */
  font: "CANAL" | "IA";
}

export interface FragmentVideoIntervencio {
  clips: ClipVideoIntervencio[];
}

/**
 * El nom de la intervenció («Sílvia Orriols») i el de l'orador del vídeo
 * («Sílvia Orriols i Serra») són la mateixa persona? Iguals un cop
 * normalitzats o, amb dues paraules o més, totes les del més curt dins del llarg.
 */
export function mateixaPersona(a: string, b: string): boolean {
  const ka = clauNomPersona(a);
  const kb = clauNomPersona(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const [curt, llarg] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
  const parts = curt.split(" ");
  if (parts.length < 2) return false;
  const paraules = new Set(llarg.split(" "));
  return parts.every((p) => paraules.has(p));
}

/** Tram de vídeo (intervenció del Canal o torn de la transcripció) d'una font. */
export interface TramVideo {
  fontClau: string;
  iniciSeg: number;
  fiSeg: number;
  hora: string | null;
  tipus: string | null;
  /** És de la persona de la intervenció */
  coincideix: boolean;
}

export interface ClipBrut {
  fontClau: string;
  iniciSeg: number;
  fiSeg: number;
  hora: string | null;
  tipusCanal: string[];
}

/** Marge abans de l'inici perquè no comenci a mitja paraula (segons). */
export const MARGE_INICI_SEG = 2;

/**
 * Agrupa els trams de la persona en clips: dins d'una mateixa font, trams
 * separats menys de `maxPausa` segons formen un sol clip, que inclou el que
 * hi ha entremig (la resposta del Govern entre la pregunta i la rèplica).
 */
export function agrupaClips(trams: TramVideo[], maxPausa = 180): ClipBrut[] {
  const perFont = new Map<string, TramVideo[]>();
  for (const t of trams) {
    if (!t.coincideix || !(t.fiSeg > t.iniciSeg)) continue;
    const l = perFont.get(t.fontClau) ?? [];
    l.push(t);
    perFont.set(t.fontClau, l);
  }
  const out: ClipBrut[] = [];
  perFont.forEach((llista, fontClau) => {
    llista.sort((a, b) => a.iniciSeg - b.iniciSeg);
    let actual: ClipBrut | null = null;
    for (const t of llista) {
      if (actual && t.iniciSeg - actual.fiSeg <= maxPausa) {
        actual.fiSeg = Math.max(actual.fiSeg, t.fiSeg);
        if (t.tipus && !actual.tipusCanal.includes(t.tipus)) actual.tipusCanal.push(t.tipus);
        continue;
      }
      actual = { fontClau, iniciSeg: Math.max(0, t.iniciSeg - MARGE_INICI_SEG), fiSeg: t.fiSeg, hora: t.hora, tipusCanal: t.tipus ? [t.tipus] : [] };
      out.push(actual);
    }
  });
  return out;
}

/** Variants del dia d'una data desada (mitjanit UTC o mitjanit local de Barcelona). */
export function diesIntervencio(data: Date, dataLocalIso: (d: Date) => string): string[] {
  return Array.from(new Set([data.toISOString().slice(0, 10), dataLocalIso(data)]));
}

/** El nom de l'òrgan del vídeo correspon a la comissió de la intervenció? */
export function mateixaComissio(comissio: string, organ: string | null | undefined): boolean {
  const net = (s: string) =>
    s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/\b(comissio|de|del|dels|la|les|el|els|i|d|l)\b/g, " ")
      .replace(/[^a-z\s]/g, " ").split(/\s+/).filter((p) => p.length > 2);
  const a = net(comissio);
  const b = new Set(net(organ ?? ""));
  return a.length > 0 && a.every((p) => b.has(p));
}
