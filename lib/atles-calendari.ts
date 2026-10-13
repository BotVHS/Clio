/**
 * Atles — calendari electoral parametritzat (mòdul PUR).
 *
 * Les dates es recalculen a partir de la data de les eleccions (o de la publicació del
 * decret de convocatòria, si es coneix). Per a les municipals (LOREG):
 *  - eleccions: quart diumenge de maig (art. 42.3), p. ex. 23/5/2027;
 *  - decret de convocatòria: publicat el dia 54 abans (art. 42.3) → 30/3/2027;
 *  - representants generals: abans del 9è dia posterior a la convocatòria (art. 168.1, 186);
 *  - presentació de candidatures: entre el 15è i el 20è dia posteriors (art. 45);
 *  - publicació de les candidatures presentades: dia 22 (art. 47.1);
 *  - esmena d'irregularitats: 48 h després de la notificació (art. 47.2);
 *  - proclamació: dia 27 (art. 47.4); publicació de les proclamades: dia 28 (art. 47.5);
 *  - campanya: comença el dia 38 i dura 15 dies (art. 51); jornada de reflexió;
 *  - designació d'interventors: fins al 3r dia abans (art. 78);
 *  - constitució dels ajuntaments: 20è dia posterior a les eleccions (art. 195).
 * Fites internes (estatuts): aprovació de les llistes pel Comitè de Govern (art. 92) i
 * termini d'impugnació de 3 dies (art. 103) abans de la presentació.
 * Tot és ajustable per elecció (AtlesEleccio.calendari) perquè l'RD de convocatòria fixa
 * les dates definitives.
 */

export type BaseFita = "CONVOCATORIA" | "ELECCIONS";

export interface DefinicioFita {
  clau: string;
  nom: string;
  base: BaseFita;
  /** Dies respecte de la base (negatiu = abans) */
  dies: number;
  /** Fi d'un interval (dies respecte de la mateixa base) */
  diesFi?: number;
  refLegal?: string;
  /** Fita interna del partit (no legal) */
  interna?: boolean;
  /** Fita clau per al comptador enrere */
  destacada?: boolean;
}

export const FITES_MUNICIPALS: ReadonlyArray<DefinicioFita> = [
  { clau: "APROVACIO_LLISTES", nom: "Límit intern: aprovació de les llistes pel Comitè de Govern", base: "CONVOCATORIA", dies: 5, refLegal: "Estatuts art. 92 i 103 (3 dies d'impugnació)", interna: true, destacada: true },
  { clau: "CONVOCATORIA", nom: "Publicació del decret de convocatòria", base: "CONVOCATORIA", dies: 0, refLegal: "LOREG art. 42.3", destacada: true },
  { clau: "REPRESENTANTS_GENERALS", nom: "Designació de representants generals", base: "CONVOCATORIA", dies: 9, refLegal: "LOREG art. 168.1 i 186", destacada: true },
  { clau: "PRESENTACIO_CANDIDATURES", nom: "Presentació de candidatures a la Junta Electoral de Zona", base: "CONVOCATORIA", dies: 15, diesFi: 20, refLegal: "LOREG art. 45 i 187", destacada: true },
  { clau: "PUBLICACIO_CANDIDATURES", nom: "Publicació de les candidatures presentades", base: "CONVOCATORIA", dies: 22, refLegal: "LOREG art. 47.1" },
  { clau: "ESMENA", nom: "Esmena d'irregularitats (48 hores)", base: "CONVOCATORIA", dies: 24, refLegal: "LOREG art. 47.2" },
  { clau: "PROCLAMACIO", nom: "Proclamació de candidatures", base: "CONVOCATORIA", dies: 27, refLegal: "LOREG art. 47.4", destacada: true },
  { clau: "PUBLICACIO_PROCLAMADES", nom: "Publicació de les candidatures proclamades", base: "CONVOCATORIA", dies: 28, refLegal: "LOREG art. 47.5" },
  { clau: "CAMPANYA", nom: "Campanya electoral", base: "CONVOCATORIA", dies: 38, diesFi: 52, refLegal: "LOREG art. 51" },
  { clau: "INTERVENTORS", nom: "Límit de designació d'interventors", base: "ELECCIONS", dies: -3, refLegal: "LOREG art. 78" },
  { clau: "REFLEXIO", nom: "Jornada de reflexió", base: "ELECCIONS", dies: -1 },
  { clau: "ELECCIONS", nom: "Jornada electoral", base: "ELECCIONS", dies: 0, destacada: true },
  { clau: "CONSTITUCIO_AJUNTAMENTS", nom: "Constitució dels ajuntaments", base: "ELECCIONS", dies: 20, refLegal: "LOREG art. 195" },
];

export const DIES_CONVOCATORIA_PER_DEFECTE = 54;

/** Ajustos per elecció (AtlesEleccio.calendari). */
export interface AjustosCalendari {
  /** Dies entre convocatòria i eleccions (per defecte 54) */
  diesConvocatoria?: number;
  /** Data fixada a mà per a una fita (ISO yyyy-mm-dd), p. ex. quan es publica l'RD */
  fites?: Record<string, string>;
  /** Fites addicionals */
  extra?: DefinicioFita[];
  /** Claus de fites desactivades */
  desactivades?: string[];
}

export interface FitaCalculada {
  clau: string;
  nom: string;
  /** yyyy-mm-dd */
  data: string;
  dataFi?: string;
  refLegal?: string;
  interna: boolean;
  destacada: boolean;
  manual: boolean;
  /** Dies des d'avui (negatiu = passada) */
  diesFins: number;
  estat: "PASSADA" | "EN_CURS" | "PENDENT";
}

const DIA = 86400000;
const utc = (iso: string | Date): number => {
  const d = typeof iso === "string" ? new Date(`${iso.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(iso.getUTCFullYear(), iso.getUTCMonth(), iso.getUTCDate()));
  return d.getTime();
};
const isoDe = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Quart diumenge de maig d'un any (data per defecte de les municipals). */
export function quartDiumengeMaig(any: number): string {
  const primer = new Date(Date.UTC(any, 4, 1));
  const dow = primer.getUTCDay(); // 0 = diumenge
  const primerDiumenge = 1 + ((7 - dow) % 7);
  return isoDe(Date.UTC(any, 4, primerDiumenge + 21));
}

/** Dies entre dues dates (b − a), en dies naturals UTC. */
export function diesEntre(a: string | Date, b: string | Date): number {
  return Math.round((utc(b) - utc(a)) / DIA);
}

export function calculaCalendari(
  eleccio: { data: string | Date; dataConvocatoria?: string | Date | null; tipus?: string },
  avui: Date,
  ajustos: AjustosCalendari | null = null,
  definicions: ReadonlyArray<DefinicioFita> = FITES_MUNICIPALS
): { eleccions: string; convocatoria: string; convocatoriaEstimada: boolean; fites: FitaCalculada[]; seguent: FitaCalculada | null } {
  const tEleccio = utc(eleccio.data);
  const diesConv = ajustos?.diesConvocatoria ?? DIES_CONVOCATORIA_PER_DEFECTE;
  const tConv = eleccio.dataConvocatoria ? utc(eleccio.dataConvocatoria) : tEleccio - diesConv * DIA;
  const tAvui = utc(avui);
  const desact = new Set(ajustos?.desactivades ?? []);
  const defs = [...definicions, ...(ajustos?.extra ?? [])].filter((d) => !desact.has(d.clau));
  const fites: FitaCalculada[] = defs.map((d) => {
    const base = d.base === "CONVOCATORIA" ? tConv : tEleccio;
    const manualIso = ajustos?.fites?.[d.clau];
    const ini = manualIso ? utc(manualIso) : base + d.dies * DIA;
    const fi = d.diesFi !== undefined ? (manualIso ? ini + (d.diesFi - d.dies) * DIA : base + d.diesFi * DIA) : undefined;
    const diesFins = Math.round((ini - tAvui) / DIA);
    const acabada = (fi ?? ini) < tAvui;
    const enCurs = !acabada && ini <= tAvui;
    return {
      clau: d.clau,
      nom: d.nom,
      data: isoDe(ini),
      ...(fi !== undefined ? { dataFi: isoDe(fi) } : {}),
      ...(d.refLegal ? { refLegal: d.refLegal } : {}),
      interna: !!d.interna,
      destacada: !!d.destacada,
      manual: !!manualIso,
      diesFins,
      estat: acabada ? "PASSADA" : enCurs ? "EN_CURS" : "PENDENT",
    };
  });
  fites.sort((a, b) => a.data.localeCompare(b.data));
  const seguent = fites.find((f) => f.estat !== "PASSADA" && f.destacada) ?? fites.find((f) => f.estat !== "PASSADA") ?? null;
  return { eleccions: isoDe(tEleccio), convocatoria: isoDe(tConv), convocatoriaEstimada: !eleccio.dataConvocatoria, fites, seguent };
}

/** Data (yyyy-mm-dd) d'una fita concreta, o null. */
export function dataFita(cal: { fites: FitaCalculada[] }, clau: string): string | null {
  return cal.fites.find((f) => f.clau === clau)?.data ?? null;
}

/** Ajustos efectius: els de l'elecció (JSON) sobre els dies de convocatòria per defecte. */
export function ajustosCalendari(json: unknown, diesConvocatoria: number = DIES_CONVOCATORIA_PER_DEFECTE): AjustosCalendari {
  const base: AjustosCalendari = { diesConvocatoria };
  if (!json || typeof json !== "object" || Array.isArray(json)) return base;
  return { ...base, ...(json as AjustosCalendari) };
}
