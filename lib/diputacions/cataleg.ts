/**
 * Catàleg d'institucions supramunicipals que Clio pot seguir: les 4
 * diputacions, l'Àrea Metropolitana de Barcelona i els consells comarcals.
 * Font del llistat: «Dades generals dels ens locals de Catalunya» (Socrata
 * 6nei-4b44, coditipus 3/6/7), verificat el 2026-10.
 *
 * Totes comparteixen les fonts estructurades (PSCP, RPC, RAISC, convenis,
 * pressupostos, liquidacions, deute), que es filtren pel `codiEns`. Les fonts
 * HTML (actes, retribucions, agenda) només existeixen per a les diputacions on
 * s'han verificat (vegeu `FONTS_HTML`).
 *
 * Les diputacions i l'AMB vénen actives per defecte; els consells comarcals es
 * creen inactius i s'activen des de /institucions/configuracio.
 */

import { prisma } from "@/lib/prisma";

export type TipusInstitucio = "DIPUTACIO" | "CONSELL_COMARCAL" | "AREA_METROPOLITANA" | "COMARCA";

export const TIPUS_INSTITUCIO_LABEL: Record<TipusInstitucio, { singular: string; plural: string }> = {
  DIPUTACIO: { singular: "Diputació", plural: "Diputacions" },
  AREA_METROPOLITANA: { singular: "Àrea metropolitana", plural: "Àrea metropolitana" },
  CONSELL_COMARCAL: { singular: "Consell comarcal", plural: "Consells comarcals" },
  COMARCA: { singular: "Comarca", plural: "Comarques (sense consell)" },
};

export interface EntradaCataleg {
  codiEns: string;
  nom: string;
  slug: string;
  tipus: TipusInstitucio;
  provincia: string;
  comarca?: string | null;
  poblacio?: number;
  colorPrimari?: string;
  urlTransparencia?: string;
  urlDadesObertes?: string;
  urlPscp?: string;
  actiuPerDefecte?: boolean;
}

export const DIPUTACIONS: EntradaCataleg[] = [
  {
    slug: "barcelona", nom: "Diputació de Barcelona", codiEns: "8000840003", tipus: "DIPUTACIO", provincia: "Barcelona",
    poblacio: 5714730, colorPrimari: "#B0001A",
    urlTransparencia: "https://transparencia.diba.cat", urlDadesObertes: "https://dadesobertes.diba.cat",
    urlPscp: "https://contractaciopublica.cat/ca/perfils-contractant/detall/11202843",
  },
  {
    slug: "girona", nom: "Diputació de Girona", codiEns: "8001760009", tipus: "DIPUTACIO", provincia: "Girona",
    poblacio: 775999, colorPrimari: "#0F4C81",
    urlTransparencia: "https://seu-e.cat/ca/web/ddgi/govern-obert-i-transparencia", urlDadesObertes: "https://seu-e.cat/ca/web/ddgi/dades-obertes",
    urlPscp: "https://contractaciopublica.cat/ca/perfils-contractant/detall/14301168",
  },
  {
    slug: "lleida", nom: "Diputació de Lleida", codiEns: "8002550006", tipus: "DIPUTACIO", provincia: "Lleida",
    poblacio: 434506, colorPrimari: "#15803D",
    urlTransparencia: "https://seu-e.cat/ca/web/diputaciolleida/govern-obert-i-transparencia", urlDadesObertes: "https://seu-e.cat/ca/web/diputaciolleida/dades-obertes",
    urlPscp: "https://contractaciopublica.cat/ca/perfils-contractant/detall/2441420",
  },
  {
    slug: "tarragona", nom: "Diputació de Tarragona", codiEns: "8004330008", tipus: "DIPUTACIO", provincia: "Tarragona",
    poblacio: 823357, colorPrimari: "#B45309",
    urlTransparencia: "https://seu-e.cat/ca/web/dipta/govern-obert-i-transparencia", urlDadesObertes: "https://seu-e.cat/ca/web/dipta/dades-obertes",
    urlPscp: "https://contractaciopublica.cat/ca/perfils-contractant/detall/19835594",
  },
];

/** AMB, consells comarcals i comarques sense consell (Socrata 6nei-4b44). */
export const SUPRAMUNICIPALS: EntradaCataleg[] = [
  { codiEns: "8101360009", nom: "Comarca del Barcelonès", slug: "cc-barcelones", tipus: "COMARCA", provincia: "Barcelona", comarca: "Barcelonès" },
  { codiEns: "8104300000", nom: "Comarca del Lluçanès", slug: "cc-llucanes", tipus: "COMARCA", provincia: "Barcelona", comarca: "Lluçanès" },
  { codiEns: "8103980001", nom: "Conselh Generau d'Aran", slug: "aran", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Aran" },
  { codiEns: "8102490004", nom: "Consell Comarcal d'Osona", slug: "cc-osona", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Osona" },
  { codiEns: "8100170005", nom: "Consell Comarcal de l'Alt Camp", slug: "cc-alt-camp", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Alt Camp" },
  { codiEns: "8100220002", nom: "Consell Comarcal de l'Alt Empordà", slug: "cc-alt-emporda", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Alt Empordà" },
  { codiEns: "8100380001", nom: "Consell Comarcal de l'Alt Penedès", slug: "cc-alt-penedes", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Alt Penedès" },
  { codiEns: "8100430008", nom: "Consell Comarcal de l'Alt Urgell", slug: "cc-alt-urgell", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Alt Urgell" },
  { codiEns: "8100560009", nom: "Consell Comarcal de l'Alta Ribagorça", slug: "cc-alta-ribagorca", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Alta Ribagorça" },
  { codiEns: "8100690004", nom: "Consell Comarcal de l'Anoia", slug: "cc-anoia", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Anoia" },
  { codiEns: "8103850006", nom: "Consell Comarcal de l'Urgell", slug: "cc-urgell", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Urgell" },
  { codiEns: "8101540003", nom: "Consell Comarcal de la Cerdanya", slug: "cc-cerdanya", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Cerdanya" },
  { codiEns: "8101670005", nom: "Consell Comarcal de la Conca de Barberà", slug: "cc-conca-de-barbera", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Conca de Barberà" },
  { codiEns: "8101920002", nom: "Consell Comarcal de la Garrotxa", slug: "cc-garrotxa", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Garrotxa" },
  { codiEns: "8102340003", nom: "Consell Comarcal de la Noguera", slug: "cc-noguera", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Noguera" },
  { codiEns: "8103040003", nom: "Consell Comarcal de la Ribera d'Ebre", slug: "cc-ribera-d-ebre", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Ribera d'Ebre" },
  { codiEns: "8103260009", nom: "Consell Comarcal de la Segarra", slug: "cc-segarra", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Segarra" },
  { codiEns: "8103470005", nom: "Consell Comarcal de la Selva", slug: "cc-selva", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Selva" },
  { codiEns: "8103790004", nom: "Consell Comarcal de la Terra Alta", slug: "cc-terra-alta", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Terra Alta" },
  { codiEns: "8101890004", nom: "Consell Comarcal de les Garrigues", slug: "cc-garrigues", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Garrigues" },
  { codiEns: "8100750006", nom: "Consell Comarcal del Bages", slug: "cc-bages", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Bages" },
  { codiEns: "8100810007", nom: "Consell Comarcal del Baix Camp", slug: "cc-baix-camp", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Baix Camp" },
  { codiEns: "8100940003", nom: "Consell Comarcal del Baix Ebre", slug: "cc-baix-ebre", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Baix Ebre" },
  { codiEns: "8101080001", nom: "Consell Comarcal del Baix Empordà", slug: "cc-baix-emporda", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Baix Empordà" },
  { codiEns: "8101150006", nom: "Consell Comarcal del Baix Llobregat", slug: "cc-baix-llobregat", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Baix Llobregat" },
  { codiEns: "8101200000", nom: "Consell Comarcal del Baix Penedès", slug: "cc-baix-penedes", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Baix Penedès" },
  { codiEns: "8101410007", nom: "Consell Comarcal del Berguedà", slug: "cc-bergueda", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Berguedà" },
  { codiEns: "8101730008", nom: "Consell Comarcal del Garraf", slug: "cc-garraf", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Garraf" },
  { codiEns: "8102060009", nom: "Consell Comarcal del Gironès", slug: "cc-girones", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Gironès" },
  { codiEns: "8102130008", nom: "Consell Comarcal del Maresme", slug: "cc-maresme", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Maresme" },
  { codiEns: "8104240003", nom: "Consell Comarcal del Moianès", slug: "cc-moianes", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Moianès" },
  { codiEns: "8102280001", nom: "Consell Comarcal del Montsià", slug: "cc-montsia", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Montsià" },
  { codiEns: "8102520002", nom: "Consell Comarcal del Pallars Jussà", slug: "cc-pallars-jussa", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Pallars Jussà" },
  { codiEns: "8102650006", nom: "Consell Comarcal del Pallars Sobirà", slug: "cc-pallars-sobira", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Pallars Sobirà" },
  { codiEns: "8102710007", nom: "Consell Comarcal del Pla d'Urgell", slug: "cc-pla-d-urgell", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Pla d'Urgell" },
  { codiEns: "8102870005", nom: "Consell Comarcal del Pla de l'Estany", slug: "cc-pla-de-l-estany", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Pla de l'Estany" },
  { codiEns: "8102900000", nom: "Consell Comarcal del Priorat", slug: "cc-priorat", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Priorat" },
  { codiEns: "8103110007", nom: "Consell Comarcal del Ripollès", slug: "cc-ripolles", tipus: "CONSELL_COMARCAL", provincia: "Girona", comarca: "Ripollès" },
  { codiEns: "8103320002", nom: "Consell Comarcal del Segrià", slug: "cc-segria", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Segrià" },
  { codiEns: "8103500000", nom: "Consell Comarcal del Solsonès", slug: "cc-solsones", tipus: "CONSELL_COMARCAL", provincia: "Lleida", comarca: "Solsonès" },
  { codiEns: "8103630008", nom: "Consell Comarcal del Tarragonès", slug: "cc-tarragones", tipus: "CONSELL_COMARCAL", provincia: "Tarragona", comarca: "Tarragonès" },
  { codiEns: "8104020002", nom: "Consell Comarcal del Vallès Occidental", slug: "cc-valles-occidental", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Vallès Occidental" },
  { codiEns: "8104190004", nom: "Consell Comarcal del Vallès Oriental", slug: "cc-valles-oriental", tipus: "CONSELL_COMARCAL", provincia: "Barcelona", comarca: "Vallès Oriental" },
  { codiEns: "8200330008", nom: "Àrea Metropolitana de Barcelona", slug: "amb", tipus: "AREA_METROPOLITANA", provincia: "Barcelona", comarca: "Barcelonès" , colorPrimari: "#00796B", actiuPerDefecte: true },
];

export const CATALEG: EntradaCataleg[] = [...DIPUTACIONS, ...SUPRAMUNICIPALS];

// ─── Fonts HTML específiques (verificades en viu) ───────────────────────────

export type FontActes =
  /** seuelectronica.diba.cat/ca/sessions-ple-{any}: ordre del dia + acta per sessió */
  | { tipus: "DIBA_SESSIONS"; plantillaUrl: string; anyInici: number; organ: string }
  /** Taula PrimeFaces de seu.ddgi.cat (paginació AJAX amb ViewState) */
  | { tipus: "PRIMEFACES"; url: string; organ: string }
  /** Tauler d'anuncis Liferay: anuncis «publicació de l'acta…» → PDF */
  | { tipus: "LIFERAY_TAULER"; url: string; maxPagines: number };

export interface FontsHtml {
  actes?: FontActes[];
  retribucions?: string[];
  agendaDiba?: boolean;
}

export const FONTS_HTML: Record<string, FontsHtml> = {
  barcelona: {
    actes: [{ tipus: "DIBA_SESSIONS", plantillaUrl: "https://seuelectronica.diba.cat/ca/sessions-ple-{any}", anyInici: 2019, organ: "Ple" }],
    retribucions: ["https://www.diba.cat/ca/web/ladiputacio/retribucions-electes"],
    agendaDiba: true,
  },
  girona: {
    actes: [
      { tipus: "PRIMEFACES", url: "https://seu.ddgi.cat/web/nivell/330/s-1/actes-i-ordres-del-dia-del-ple", organ: "Ple" },
      { tipus: "PRIMEFACES", url: "https://seu.ddgi.cat/web/nivell/1910/s-1/actes--ordres-del-dia-i-convocatories-dels-organs-col-legiats", organ: "Junta de Govern" },
    ],
    retribucions: [
      "https://seu-e.cat/ca/web/ddgi/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/organitzacio-politica-i-retribucions/retribucions-alts-carrecs-207",
    ],
  },
  lleida: {
    // Sense font pública d'actes estable verificada (2026-10): la seu electrònica pròpia talla la connexió.
    retribucions: [
      "https://seu-e.cat/ca/web/diputaciolleida/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/organitzacio-politica-i-retribucions/regim-economic-dels-membres-electes-de-la-corporacio-190",
      "https://seu-e.cat/ca/web/diputaciolleida/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/organitzacio-politica-i-retribucions/alts-carrecs-personal-directiu-i-carrecs-eventuals",
    ],
  },
  tarragona: {
    actes: [{ tipus: "LIFERAY_TAULER", url: "https://seuelectronica.dipta.cat/tauler-d-anuncis", maxPagines: 240 }],
    retribucions: [
      "https://www.seu-e.cat/ca/web/dipta/govern-obert-i-transparencia/informacio-institucional-i-organitzativa/organitzacio-politica-i-retribucions/retribucions-alts-carrecs-198",
    ],
  },
};

/** Fonts HTML d'una institució: catàleg + sobreescriptures desades a `Diputacio.config`. */
export function fontsHtml(slug: string, config?: unknown): FontsHtml {
  const base = FONTS_HTML[slug] ?? {};
  if (config && typeof config === "object") {
    const c = config as Partial<FontsHtml>;
    return {
      actes: Array.isArray(c.actes) ? c.actes : base.actes,
      retribucions: Array.isArray(c.retribucions) ? c.retribucions : base.retribucions,
      agendaDiba: typeof c.agendaDiba === "boolean" ? c.agendaDiba : base.agendaDiba,
    };
  }
  return base;
}

/**
 * Garanteix que totes les institucions del catàleg existeixen a la BD (abans
 * calia executar scripts/seed-diputacions.ts manualment). No toca `actiu` ni
 * cap camp ja editat; només completa el que falta.
 */
export async function asseguraCataleg(): Promise<{ creades: number }> {
  const existents = await prisma.diputacio.findMany({ select: { slug: true, codiEns: true, tipus: true, provincia: true } });
  const perSlug = new Map(existents.map((e) => [e.slug, e]));
  let creades = 0;
  for (let i = 0; i < CATALEG.length; i++) {
    const e = CATALEG[i];
    const ordre = e.tipus === "DIPUTACIO" ? i : e.tipus === "AREA_METROPOLITANA" ? 10 : 100 + i;
    const ex = perSlug.get(e.slug);
    if (!ex) {
      await prisma.diputacio.create({
        data: {
          slug: e.slug, nom: e.nom, codiEns: e.codiEns, tipus: e.tipus, provincia: e.provincia, comarca: e.comarca ?? null,
          poblacio: e.poblacio ?? null, colorPrimari: e.colorPrimari ?? null,
          urlTransparencia: e.urlTransparencia ?? null, urlDadesObertes: e.urlDadesObertes ?? null, urlPscp: e.urlPscp ?? null,
          actiu: e.tipus === "DIPUTACIO" || !!e.actiuPerDefecte, ordre,
        },
      });
      creades++;
    } else if (!ex.codiEns || !ex.provincia) {
      await prisma.diputacio.update({
        where: { slug: e.slug },
        data: { codiEns: ex.codiEns || e.codiEns, provincia: ex.provincia || e.provincia, tipus: e.tipus, ordre, comarca: e.comarca ?? null },
      });
    }
  }
  return { creades };
}
