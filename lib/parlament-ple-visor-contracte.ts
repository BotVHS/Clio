/**
 * PLE_VISOR_LLEST — contracte de dades del visor de sessions del Parlament
 * (vídeo del Canal Parlament + ordre del dia amb minuts + transcripció
 * sincronitzada per orador). Fitxer pur (només tipus i constants): el pot
 * importar el client (components/parlament/ple-visor/**).
 *
 * API: GET /api/parlament/espais/[slug]/sessions/[id]/visor → PleVisorDTO
 * (servidor: lib/parlament-ple-visor-server.ts). A partir d'aquí, només canvis
 * additius (camps nous opcionals); si cal trencar-lo, s'incrementa `versio`.
 *
 * Temps: tots els segons (`iniciSeg`, `fiSeg`) són relatius a la font de vídeo
 * (`fontId`), és a dir, al fitxer HLS d'aquell fragment del Canal. Un ple de
 * diversos dies (o matí/tarda) té diverses fonts; per reproduir un segment cal
 * carregar la seva font i fer `currentTime = iniciSeg`.
 *
 * Fonts de dades: per defecte, la transcripció pròpia (WhisperX + Qwen) dels
 * vídeos que en tenen; amb ?oficial=1, la del Parlament («aparcada»):
 * vídeos i intervencions (estrats) del Canal Parlament;
 * punts amb rang de temps del Canal (regio_pods) o, si no n'hi ha, sense temps;
 * text dels torns de paraula de la transcripció en brut (pendent de
 * verificació) o del DSPC quan s'ha publicat, alineat seqüencialment amb les
 * intervencions per nom d'orador.
 */

export const PLE_VISOR_VERSIO = 1 as const;

/** Font de vídeo reproduïble (un fragment continu del Canal Parlament). */
export interface VisorFontVideo {
  /** Identificador estable dins del DTO (fragment del Canal o vídeo) */
  id: string;
  /** P15_ID_VIDEO i P15_ID_AGRUPACIO del Canal */
  videoId: string;
  agrupacio: string;
  titol: string;
  /**
   * "hls" (application/vnd.apple.mpegurl: natiu a Safari/iOS; a la resta cal hls.js)
   * o "mp4" quan el vídeo ja s'ha descarregat al Drive (còpia local servida amb
   * Range: el navegador en va demanant trossos a mesura que es reprodueix).
   */
  tipus: "hls" | "mp4";
  /** URL per a <video>: .m3u8 del Canal o la còpia local (null si el Canal encara no l'ha publicat) */
  url: string | null;
  /** Còpia local descarregada (lib/parlament-videos-descarrega.ts): `url` apunta a Clio */
  local?: boolean;
  /** HLS original del Canal quan `url` és la còpia local (alternativa si el fitxer falla) */
  urlHls?: string | null;
  /** Fitxer del vídeo al Drive (DriveNode) quan s'ha descarregat */
  driveNodeId?: string | null;
  /** Només àudio (HLS), si n'hi ha */
  urlAudio: string | null;
  /** Pàgina del vídeo al Canal Parlament (alternativa si no es pot reproduir) */
  urlCanal: string;
  /** Hora de rellotge («09:00:00») corresponent al segon 0 de la font, si es pot deduir */
  horaInici: string | null;
  /** Segon de la font on comença la sessió (primera intervenció) */
  offsetIniciSeg: number;
  /** Durada aproximada (segons) */
  duradaSeg: number | null;
  /** Data local del vídeo (AAAA-MM-DD) */
  dia: string;
  /** Emissió amb llengua de signes */
  signes: boolean;
  /**
   * D'on surten els segments d'aquesta font: CANAL (estrats del Canal Parlament),
   * WHISPERX (transcripció pròpia i diarització amb IA de l'àudio, lib/parlament-transcripcio-ia.ts)
   * o WHISPERX_QWEN (la mateixa, corregida i amb els parlants identificats amb Qwen,
   * lib/parlament-transcripcio-revisio.ts). null/absent: sense segments.
   */
  tornsFont?: "CANAL" | "WHISPERX" | "WHISPERX_QWEN" | null;
}

export interface VisorGrup {
  codi: string | null;
  sigles: string;
  nom: string;
  color: string | null;
  propi: boolean;
}

/** Orador (persona) que apareix al vídeo o a la transcripció. */
export interface VisorOrador {
  /** Clau estable dins del DTO (nom normalitzat) */
  clau: string;
  nom: string;
  /** ParlamentDiputat enllaçat (per codi o per nom) */
  diputatId: string | null;
  diputatCodi: string | null;
  foto: string | null;
  grup: VisorGrup | null;
  /** «President del Parlament», «Consellera d'Educació…», «Departament de Salut», «Portaveu»… */
  carrec: string | null;
  /** PRESIDENCIA (Mesa del Parlament) | GOVERN | DIPUTAT | ALTRE */
  rol: "PRESIDENCIA" | "GOVERN" | "DIPUTAT" | "ALTRE";
  /** Diputat del grup propi de l'espai */
  propi: boolean;
}

/** Punt de l'ordre del dia amb el seu minut al vídeo (si es coneix). */
export interface VisorPunt {
  /** Índex dins de `punts` */
  index: number;
  /** Número del punt a l'ordre del dia publicat (null si només surt al Canal) */
  ordre: number | null;
  titol: string;
  numTrams: string[];
  tramit: string | null;
  proponents: string | null;
  /** Resultat publicat (APROVAT, REBUTJAT, SUBSTANCIAT...) */
  resultat: string | null;
  vots: { favor: number | null; contra: number | null; abstencio: number | null } | null;
  /** Font i rang de temps; null si no es coneix */
  fontId: string | null;
  iniciSeg: number | null;
  fiSeg: number | null;
  /** Hora de rellotge d'inici («09:31») */
  hora: string | null;
  /** D'on surt el temps: CANAL (índex del Canal), INFERIT (deduït de les intervencions) o null */
  origenTemps: "CANAL" | "INFERIT" | null;
  /** Cos (text pla) de la iniciativa del punt tal com es va presentar al BOPC, si es coneix */
  cos?: string;
}

/** Intervenció (segment del vídeo) amb l'orador i, si n'hi ha, el text. */
export interface VisorSegment {
  /**
   * Identificador estable entre sincronitzacions: "e" + id de l'estrat del Canal
   * (clau natural a BD: ParlamentIntervencioVideo (videoId, estratId)). Per enllaçar
   * des de la cerca: visor de la sessió amb ?t=<iniciSeg>&font=<fontId> o ?segment=<id>.
   */
  id: string;
  fontId: string;
  iniciSeg: number;
  fiSeg: number;
  /** Hora de rellotge («09:00:04») */
  inici: string | null;
  /** «Exposició», «Resposta», «Rèplica», «Ordenació del debat»… */
  tipus: string | null;
  /** VisorOrador.clau */
  orador: string;
  /** Índex del punt (VisorPunt.index) al qual pertany, per rang de temps */
  punt: number | null;
  /** Text de la intervenció (torn de la transcripció alineat), si n'hi ha */
  text: string | null;
  /** Torns de `torns` que s'hi han alineat */
  torns: number[];
  /**
   * Text alineat amb el vídeo a nivell de frase o paraula (segons relatius a la font).
   * El Canal Parlament no publica subtítols: només s'omple als segments de la
   * transcripció amb IA (font WHISPERX: frases de Whisper i, si el worker les envia, paraules).
   */
  alineacio?: Array<{ iniciSeg: number; fiSeg: number; text: string; paraules?: Array<{ iniciSeg: number; fiSeg: number; text: string }> }>;
  /** D'on surt el segment: CANAL (estrat; per defecte) o WHISPERX / WHISPERX_QWEN (id "w<transcripcioId>-<n>") */
  font?: "CANAL" | "WHISPERX" | "WHISPERX_QWEN";
  /** WHISPERX: confiança de l'atribució de l'orador (0-1; 1 = correcció manual) */
  confianca?: number;
  /** WHISPERX: com s'ha atribuït l'orador (TEXT del DSPC, MENCIO «té la paraula», PRESIDENCIA, MANUAL) */
  metodeOrador?: "TEXT" | "CANAL" | "MENCIO" | "PRESIDENCIA" | "QWEN" | "MANUAL" | null;
  /** WHISPERX: etiqueta de la diarització («SPEAKER_03») i transcripció, per corregir l'orador */
  parlantIa?: { transcripcioId: string; speaker: string | null; segments?: number[] };
}

/** Torn de paraula de la transcripció o del DSPC. */
export interface VisorTorn {
  /** Índex dins de `torns` */
  index: number;
  /** Encapçalament tal com surt («El president», «Sílvia Orriols Serra») */
  encapcalament: string;
  /** VisorOrador.clau si s'ha pogut identificar */
  orador: string | null;
  text: string;
  pagina: number | null;
  /** URL del PDF (amb #page=N si es coneix la pàgina) */
  document: string;
  font: "DSPC" | "TRANSCRIPCIO";
  /** Segment del vídeo amb què s'ha alineat */
  segment: string | null;
  /** Tram del punt que s'estava tractant (de les capçaleres de punt de la transcripció) */
  numTram: string | null;
}

export interface VisorCobertura {
  /** Hi ha alguna font de vídeo reproduïble */
  video: boolean;
  segments: number;
  /** Segments amb orador enllaçat a un diputat */
  segmentsAmbDiputat: number;
  punts: number;
  puntsAmbTemps: number;
  torns: number;
  /** Segments amb text alineat */
  segmentsAmbText: number;
  /** DSPC (oficial), TRANSCRIPCIO (en brut) o null si no n'hi ha */
  fontText: "DSPC" | "TRANSCRIPCIO" | null;
  /** D'on surten els segments: CANAL, WHISPERX, MIXT (fonts diferents) o null (cap segment) */
  tornsFont?: "CANAL" | "WHISPERX" | "WHISPERX_QWEN" | "MIXT" | null;
  /** Segments de la transcripció amb IA */
  segmentsIa?: number;
}

export interface PleVisorDTO {
  versio: typeof PLE_VISOR_VERSIO;
  sessio: {
    id: string;
    organCodi: string;
    organNom: string;
    numSessio: string | null;
    /** Inici (ISO) i dia local */
    data: string;
    dia: string;
    hora: string | null;
    estat: "CONVOCADA" | "CELEBRADA" | "SUSPESA";
    caracter: string | null;
    lloc: string | null;
  };
  fonts: VisorFontVideo[];
  punts: VisorPunt[];
  segments: VisorSegment[];
  oradors: VisorOrador[];
  torns: VisorTorn[];
  /** Documents de text d'on surten els torns */
  documents: Array<{ url: string; titol: string; font: "DSPC" | "TRANSCRIPCIO" }>;
  cobertura: VisorCobertura;
  /** Estat de la transcripció amb IA (una entrada per vídeo que en té) */
  transcripcioIa?: Array<{
    id: string; videoId: string; fontId: string; estat: string; progres: number; fase: string | null; error: string | null; model: string | null; completatAt: string | null;
    /** Versió vigent (0 = crua de WhisperX; ≥ 1 = revisada amb Qwen) i estat de la revisió */
    revisioVersio?: number;
    revisioEstat?: string | null;
  }>;
  /**
   * Font principal dels segments: IA (transcripció pròpia, per defecte quan n'hi
   * ha) o OFICIAL (Canal Parlament + DSPC/transcripció del Parlament, amb
   * ?oficial=1 = «Mostra la transcripció oficial»).
   */
  fontPrincipal?: "IA" | "OFICIAL";
  /** Hi ha transcripció pròpia completada en algun vídeo */
  iaDisponible?: boolean;
  /** Hi ha contingut oficial (intervencions del Canal o torns DSPC/transcripció) */
  oficialDisponible?: boolean;
}
