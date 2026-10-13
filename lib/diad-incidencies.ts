/**
 * Dia D — catàleg d'incidències (A-funcional §4). PUR.
 *
 * El `codi` es desa a DiaDIncidencia.codi i és estable. La gravetat S1-S4 es tradueix
 * a DiaDGravetat (S1 CRITICA, S2 ALTA, S3 MITJANA, S4 BAIXA).
 */

import type { DiaDFase, DiaDGravetat } from "@prisma/client";
import { gravetatDeS, type GravetatRegla } from "./diad-core";

/** R registrar · P protesta + constància a l'acta de sessió · PD protesta per duplicat · Q reclamació sobre paperetes · J JEZ · N notari · F Fiscalia/jutjat · E escalar al war room */
export type CodiAccio = "R" | "P" | "PD" | "Q" | "J" | "N" | "F" | "E";

export const ACCIONS: Record<CodiAccio, string> = {
  R: "Registra-ho a l'app",
  P: "Protesta verbal i demana que consti a l'acta de sessió",
  PD: "Protesta per duplicat amb remissió a la Junta",
  Q: "Reclamació formal sobre la papereta o l'escrutini (es conserva la papereta)",
  J: "Truca o escriu a la Junta Electoral de Zona",
  N: "Requereix un notari",
  F: "Denúncia a la Fiscalia o al jutjat de guàrdia",
  E: "Escala al war room",
};

export interface TipusIncidencia {
  codi: string;
  titol: string;
  fase: DiaDFase;
  s: GravetatRegla;
  gravetat: DiaDGravetat;
  /** Matís de gravetat (p. ex. "S2 si >30 min") */
  notaGravetat?: string;
  accions: CodiAccio[];
  /** Instruccions addicionals de l'acció */
  notaAccio?: string;
  plantilles: string[];
  base: string;
  /** Fragment predefinit de descripció per a la plantilla T-02 (§6) */
  fragment?: string;
}

type Fila = [codi: string, titol: string, s: GravetatRegla, accions: string, plantilles: string, base: string, extra?: { notaGravetat?: string; notaAccio?: string; fragment?: string }];

function crea(fase: DiaDFase, files: Fila[]): TipusIncidencia[] {
  return files.map(([codi, titol, s, accions, plantilles, base, extra]) => ({
    codi,
    titol,
    fase,
    s,
    gravetat: gravetatDeS(s),
    accions: accions.split(",").map((a) => a.trim()).filter(Boolean) as CodiAccio[],
    plantilles: plantilles ? plantilles.split(",").map((p) => p.trim()) : [],
    base,
    ...(extra ?? {}),
  }));
}

export const CATALEG_INCIDENCIES: TipusIncidencia[] = [
  ...crea("CONSTITUCIO", [
    ["INC-CON-01", "Negativa a donar possessió a un interventor acreditat dins d'hora", "S1", "P,J,E,N", "T-02", "82.1, 146.1.c"],
    ["INC-CON-02", "Mesa sense talons o dubte d'autenticitat: possessió amb reserva", "S3", "R", "", "82.1, 82.3", { notaAccio: "Verifica que consti la reserva a l'acta" }],
    ["INC-CON-03", "Mesa no constituïda o substitució irregular de membres", "S2", "P,J,E", "T-02", "80"],
    ["INC-CON-04", "Candidat formant part de la mesa", "S2", "P,J", "T-02", "27.1"],
    ["INC-CON-05", "Material absent o defectuós (urna sense precinte, sense cabina, actes o cens)", "S2", "P,J", "T-02", "81.4"],
    ["INC-CON-06", "Paperetes de la candidatura absents, insuficients o defectuoses", "S1", "P,J,E", "T-02", "81.2, 84.4", { notaAccio: "Reposa-les amb paperetes de reserva; pot ser massiu: avisa el war room" }],
    ["INC-CON-07", "Interventor no presentat a les 8:15", "S2", "E", "", "79.4", { notaAccio: "Reassignar un apoderat (pot actuar en absència de l'interventor, 79.4)" }],
    ["INC-CON-08", "Acta de constitució incompleta o errònia (hi falta l'interventor)", "S2", "P", "T-02", "83.2"],
    ["INC-CON-09", "Negativa o demora a lliurar còpia de l'acta de constitució", "S2", "PD", "T-01", "83.3"],
    ["INC-CON-10", "Local inaccessible o mal senyalitzat", "S3", "R,J", "", "91.2"],
  ]),
  ...crea("OBERTURA", [
    ["INC-OBE-01", "Inici de la votació després de les 9:00", "S3", "P", "T-02", "84.1", { notaGravetat: "S2 si el retard supera 30 min" }],
    ["INC-OBE-02", "Suspensió o interrupció de la votació", "S1", "P,J,E", "T-02", "84.2-4", { notaAccio: "Demana còpia de l'escrit raonat" }],
  ]),
  ...crea("VOTACIO", [
    ["INC-VOT-01", "Elector admès sense document vàlid (fotocòpia, sense foto)", "S2", "P", "T-02", "85.1", { notaAccio: "Identifica'l pel número de llista, mai pel nom a l'app" }],
    ["INC-VOT-02", "Vot de persona no inscrita sense certificació o sentència, o d'estranger en elecció no permesa", "S1", "P", "T-02", "85, 176"],
    ["INC-VOT-03", "Vot presencial d'un elector amb «C» o d'un interventor acreditat a una altra mesa", "S1", "P,F", "T-02", "72-73, 78.2, 142", { fragment: "La Mesa ha admès el vot presencial de l'elector amb número {{n}} de la llista del cens, que figura marcat amb la lletra 'C' com a sol·licitant de vot per correu." }],
    ["INC-VOT-04", "Doble vot o suplantació", "S1", "P,F", "T-02", "85.4, 142", { notaAccio: "Demana que es passi el tant de culpa al jutjat" }],
    ["INC-VOT-05", "Dubte d'identitat resolt irregularment", "S2", "P", "T-02", "85.4"],
    ["INC-VOT-06", "El president amaga el sobre, l'introdueix ell o no diu «vota»", "S2", "P", "T-02", "86.3"],
    ["INC-VOT-07", "Anotació incorrecta o omesa a la llista numerada", "S2", "P", "T-02", "86.4"],
    ["INC-VOT-08", "Vulneració del secret del vot (acompanyant no justificat, fotos de vots, cabina inexistent)", "S2", "P", "T-02", "86.1, 87"],
    ["INC-VOT-09", "La mesa impedeix votar a una persona amb discapacitat", "S1", "P,J", "T-02", "Instr. JEC 7/2019; LO 2/2018"],
    ["INC-VOT-10", "Propaganda, grups o coaccions al local o a les immediacions", "S2", "P,N,J", "T-02,T-05", "93, 144, 146", { notaGravetat: "S1 si hi ha coacció", notaAccio: "Demana la força pública (92); denúncia (F) si hi ha coacció" }],
    ["INC-VOT-11", "Paperetes de la candidatura desaparegudes, amagades o barrejades", "S1", "P,E", "T-02", "84.4", { notaAccio: "Reposa-les; si no n'hi ha, exigeix la interrupció de la votació (84.4)", fragment: "Entre les {{h1}} i les {{h2}} h no hi havia paperetes de la candidatura {{candidatura}} a la cabina ni a la taula auxiliar. La Presidència no ha reposat les paperetes ni interromput la votació malgrat haver-ho advertit a les {{h1}} h." }],
    ["INC-VOT-12", "Mesa amb menys de 2 membres presents", "S3", "P", "T-02", "89"],
    ["INC-VOT-13", "Impediment d'entrada o expulsió d'un interventor o apoderat", "S1", "N,J,E,F", "T-05", "77, 146.1.c"],
    ["INC-VOT-14", "Coacció o compra de vots observada", "S1", "N,F,E", "T-05", "146.1.a-b"],
    ["INC-VOT-15", "Altercat d'ordre públic (consta el nom de qui el provoca)", "S3", "P", "T-02", "94"],
  ]),
  ...crea("TANCAMENT", [
    ["INC-TAN-01", "Tancament abans de les 20:00 o admissió d'electors arribats després", "S1", "P", "T-02", "88.1"],
    ["INC-TAN-02", "No es prorroga la votació després d'una interrupció", "S1", "P", "T-02", "84.4"],
  ]),
  ...crea("VOT_CORREU", [
    ["INC-COR-01", "Vot per correu obert o introduït abans de les 20:00", "S1", "P", "T-02", "88.2"],
    ["INC-COR-02", "Vot per correu sense certificat introduït a l'urna", "S1", "P", "T-02", "88.2, 141"],
    ["INC-COR-03", "Vot per correu d'un elector no inscrit a la mesa", "S1", "P", "T-02", "88.2"],
    ["INC-COR-04", "Obertura del sobre de votació del vot per correu", "S1", "P", "T-02", "88.2"],
    ["INC-COR-05", "Elector «C» que ha votat presencialment i per correu", "S1", "P,J", "T-02", "142"],
    ["INC-COR-06", "Sobres arribats després de les 20:00 introduïts", "S2", "P", "T-02", "73.4"],
    ["INC-VMI-01", "Interventor no censat a la mesa sense anotar la secció", "S3", "P", "T-02", "88.3"],
    ["INC-VMI-02", "Interventor d'un altre municipi o circumscripció vota a la mesa", "S1", "P", "T-02", "79.1"],
    ["INC-VMI-03", "Llistes numerades sense signar al marge o sota l'últim nom", "S2", "P", "T-02", "88.4"],
  ]),
  ...crea("ESCRUTINI", [
    ["INC-ESC-01", "Escrutini suspès, no públic o expulsió d'interventor", "S1", "P,N,J", "T-02", "95.2"],
    ["INC-ESC-02", "Ordre d'escrutini incorrecte", "S3", "P", "T-02", "95.3"],
    ["INC-ESC-03", "Paperetes no mostrades, escrutini en piles o no llegides en veu alta", "S1", "P", "T-04", "95.4"],
    ["INC-ESC-04", "Negativa a deixar examinar una papereta", "S2", "P", "T-04", "95.5"],
    ["INC-ESC-05", "Qualificació errònia de vots (nul / blanc / vàlid)", "S1", "Q", "T-03", "96, 97.3", { notaAccio: "Una reclamació per cada papereta: es conserva i s'adjunta a l'acta" }],
    ["INC-ESC-06", "Sobres llençats abans de la confrontació", "S2", "P", "T-04", "97.1"],
    ["INC-ESC-07", "Sobres ≠ votants anotats", "S1", "P", "T-04", "97.1", { notaAccio: "Fes constar la xifra exacta", fragment: "Finalitzat el recompte, el nombre de sobres ({{s}}) no coincideix amb el nombre de votants anotats a la llista numerada ({{v}}); diferència: {{diferencia}}." }],
    ["INC-ESC-08", "El president no pregunta per protestes o es nega a admetre-les", "S1", "PD", "T-04,T-06", "97.2, 139.6", { notaAccio: "Esmenta l'art. 139.6" }],
    ["INC-ESC-09", "Recompte paral·lel ≠ resultat anunciat", "S1", "Q", "T-04", "97", { notaAccio: "Demana revisar les piles abans de destruir les paperetes" }],
    ["INC-ESC-10", "Destrucció de paperetes nul·les o reclamades", "S1", "P,N", "T-04", "97.3"],
  ]),
  ...crea("ACTES", [
    ["INC-ACT-01", "Acta d'escrutini incompleta", "S2", "P", "T-04", "98.1"],
    ["INC-ACT-02", "Acta amb error aritmètic", "S1", "P", "T-04", "105.4, 106.1", { notaAccio: "Demana'n la correcció", fragment: "L'acta d'escrutini consigna {{V}} votants, però la suma de vots nuls ({{N}}), blancs ({{B}}) i a candidatures ({{sumaCandidatures}}) és {{suma}}." }],
    ["INC-ACT-03", "Vots intercanviats entre files o candidatures", "S1", "P", "T-04", "—"],
    ["INC-ACT-04", "Acta no exposada", "S3", "P", "T-02", "98.1"],
    ["INC-ACT-05", "Negativa a lliurar còpia de l'acta d'escrutini o de sessió", "S1", "PD", "T-01,T-06", "98.1, 99.2", { notaAccio: "Esmenta els arts. 99.2 i 139.3" }],
    ["INC-ACT-06", "Negativa a consignar una protesta a l'acta de sessió", "S1", "PD", "T-06", "99.1, 139.6", { notaAccio: "Protesta per duplicat i remissió a la Junta" }],
    ["INC-ACT-07", "Acta de sessió ≠ acta d'escrutini", "S1", "P", "T-04", "99.1"],
    ["INC-ACT-08", "Acta de la tauleta (MAE) ≠ recompte", "S1", "P", "T-04", "—"],
    ["INC-ACT-09", "Dada transmesa a l'Administració ≠ acta", "S2", "E", "T-07", "98.2", { notaAccio: "Prepara l'observació per a l'escrutini general" }],
  ]),
  ...crea("LLIURAMENT", [
    ["INC-SOB-01", "Documentació mal distribuïda als sobres (p. ex. paperetes reclamades fora del sobre 1)", "S2", "P", "T-02", "100"],
    ["INC-SOB-02", "Sobres no signats o no tancats", "S2", "P", "T-02", "100.4"],
    ["INC-SOB-03", "Retard injustificat o desviació en el lliurament al jutjat", "S2", "R,E", "", "101"],
    ["INC-SOB-04", "Sobre 3 no lliurat a Correus", "S3", "R,E", "", "102"],
  ]),
  ...crea("POSTERIOR", [
    ["INC-POS-01", "Dada llegida a l'escrutini general ≠ còpia d'acta pròpia", "S1", "E", "T-07", "106.2", { notaAccio: "Observació puntual sobre l'exactitud de la dada" }],
    ["INC-POS-02", "Còmput d'acta amb més votants que electors o acta doble", "S1", "Q", "T-07,T-08", "105.4"],
    ["INC-POS-03", "Falta el sobre 1: s'ha de suplir amb el 3 o amb la còpia de l'apoderat", "S2", "E", "T-07", "105.3", { notaAccio: "Aporta la còpia original" }],
    ["INC-POS-04", "La Junta no admet observacions o no les consigna", "S1", "Q", "T-08", "108.1-2"],
  ]),
  ...crea("VOTACIO", [
    ["INC-ALTRES", "Altres incidències", "S3", "R,E", "T-02", "—"],
  ]),
  ...crea("ACTES", [
    ["INC-AUTO-01", "Discrepància detectada automàticament a l'acta (validació o recompte paral·lel)", "S1", "E", "T-04", "97, 105.4", { notaAccio: "Revisar l'acta contra la còpia en paper abans que es destrueixin les paperetes" }],
  ]),
];

const PER_CODI = new Map(CATALEG_INCIDENCIES.map((i) => [i.codi, i]));

export function tipusIncidencia(codi: string): TipusIncidencia | null {
  return PER_CODI.get(codi) ?? null;
}

/** Cal escalar automàticament al war room (acció E o gravetat S1)? */
export function escalaDirecte(t: TipusIncidencia): boolean {
  return t.accions.includes("E") || t.s === "S1";
}

/** Botons d'incidència ràpida (2 tocs, A-uiux §2.4) → codi del catàleg. */
export const INCIDENCIES_RAPIDES: { clau: string; etiqueta: string; codi: string }[] = [
  { clau: "EXPULSIO", etiqueta: "No em deixen entrar o m'expulsen", codi: "INC-VOT-13" },
  { clau: "PAPERETES", etiqueta: "Falten paperetes o sobres", codi: "INC-VOT-11" },
  { clau: "VOT_DUBTOS", etiqueta: "Vot dubtós o nul discutit", codi: "INC-ESC-05" },
  { clau: "PROPAGANDA", etiqueta: "Pressió o propaganda a prop de la mesa", codi: "INC-VOT-10" },
  { clau: "CENS", etiqueta: "Error al cens o persona no inscrita", codi: "INC-VOT-02" },
  { clau: "COPIA_ACTA", etiqueta: "Em neguen una còpia de l'acta", codi: "INC-ACT-05" },
  { clau: "MESA", etiqueta: "Mesa mal constituïda", codi: "INC-CON-03" },
  { clau: "ALTRES", etiqueta: "Altres", codi: "INC-ALTRES" },
];

/** Incidències d'una fase (per al selector). */
export function incidenciesPerFase(fase: DiaDFase): TipusIncidencia[] {
  return CATALEG_INCIDENCIES.filter((i) => i.fase === fase);
}
