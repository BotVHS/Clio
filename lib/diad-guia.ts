/**
 * Dia D — guia legal ràpida «Què puc fer si…» (A-funcional §0-§1, §3-§4). PUR.
 * Contingut orientatiu, revisable per l'àrea jurídica; funciona sense connexió.
 */

import { normalitzaText } from "./diad-core";

export interface FitxaGuia {
  id: string;
  titol: string;
  /** Resum en llenguatge planer ("Tens dret a…") */
  dret: string;
  passos: string[];
  base: string;
  /** Codi d'incidència per prellenar-ne una */
  incidencia: string | null;
  plantilla: string | null;
  paraules: string[];
}

export const AVIS_GUIA = "Aquesta guia és orientativa. Segueix les indicacions del coordinador i del president de la mesa.";
export const DATA_REVISIO_GUIA = "2026-10-13";

export const PRINCIPIS: { titol: string; text: string }[] = [
  { titol: "El que no consta a l'acta de sessió gairebé no existeix", text: "Les reclamacions posteriors només poden referir-se a incidències recollides a les actes (art. 106.1 i 108.2). Aconsegueix que cada incidència quedi escrita a l'acta de sessió i tingues-ne còpia (art. 99)." },
  { titol: "Les paperetes es destrueixen", text: "Només es conserven les nul·les i les reclamades (art. 97.3). Davant d'una papereta dubtosa, reclamar és l'única manera de conservar la prova." },
  { titol: "Ets funcionari públic a efectes penals", text: "L'interventor té responsabilitat penal si consent, podent evitar-ho, un vot irregular o no formula la protesta corresponent (art. 135.1 i 140.1.g). La mesa que nega o retarda l'admissió de protestes comet delicte (art. 139.6)." },
  { titol: "Arriba abans de les 8:30", text: "Si et presentes després de l'acta de constitució no et donen possessió (art. 82.4). Objectiu: al local a les 7:45." },
  { titol: "La còpia de l'acta és una prova", text: "Si falten els sobres, es pot fer servir la còpia que presenti un apoderat (art. 105.3). Guarda el paper i fes-ne foto." },
  { titol: "Cap propaganda", text: "Identificació discreta sí (adhesiu amb sigles i «interventor/apoderat»); roba amb símbols, no (art. 93)." },
  { titol: "Secret del vot i dades personals", text: "Cap foto de votants, cabines o paperetes en mans d'electors, i cap registre de qui ha votat." },
];

export const GUIA: FitxaGuia[] = [
  {
    id: "NO-POSSESSIO",
    titol: "No em deixen ser a la mesa com a interventor",
    dret: "Si arribes entre les 8:00 i les 8:30 amb credencial i DNI, el president t'ha de donar possessió, encara que dubti dels talons: si ho exigeixes, ho ha de fer amb reserva a l'acta.",
    passos: ["Mostra la credencial original i el DNI i demana que la numerin per ordre d'arribada (82.2).", "Si dubta o no té talons, exigeix la possessió amb reserva (82.1).", "Si es nega, demana que consti a l'acta (plantilla T-02) i avisa el coordinador.", "Si persisteix, notari i JEZ (és delicte, 146.1.c)."],
    base: "LOREG 79, 82.1-2, 146.1.c",
    incidencia: "INC-CON-01",
    plantilla: "T-02",
    paraules: ["possessio", "credencial", "talons", "entrar", "interventor"],
  },
  {
    id: "EXPULSIO",
    titol: "M'expulsen o no em deixen entrar al local",
    dret: "Interventors i apoderats tenen dret a entrar i romandre al local (art. 91.3). Impedir-ho és delicte.",
    passos: ["Mantén la calma i identifica't amb la credencial.", "Registra la incidència a l'app (botó vermell).", "Truca al coordinador: s'activaran notari i JEZ.", "Fes servir la plantilla T-05 per a la JEZ."],
    base: "LOREG 77, 91.3, 146.1.c",
    incidencia: "INC-VOT-13",
    plantilla: "T-05",
    paraules: ["expulsio", "fora", "entrar", "local", "policia"],
  },
  {
    id: "PAPERETES",
    titol: "Falten paperetes de la nostra candidatura",
    dret: "A la cabina hi ha d'haver paperetes de totes les candidatures. Pots reposar-les amb paperetes oficials que portis.",
    passos: ["Reposa-les amb les paperetes de reserva (84.4).", "Si no en tens, demana al president que interrompi la votació (màx. 1 h, després es prorroga).", "Demana que consti a l'acta (T-02) i avisa el coordinador: pot ser un problema de moltes meses."],
    base: "LOREG 81.2, 84.4",
    incidencia: "INC-VOT-11",
    plantilla: "T-02",
    paraules: ["paperetes", "cabina", "falten", "sobres"],
  },
  {
    id: "NO-CENS",
    titol: "Una persona no és al cens i vol votar",
    dret: "Només pot votar qui és a la llista del cens o porta certificació censal específica o sentència. La targeta censal no serveix.",
    passos: ["Fes notar al president que no figura al cens.", "Si vota igualment, reclama perquè consti a l'acta, identificant-la només pel número (mai noms a l'app).", "Registra la incidència."],
    base: "LOREG 85.1, 85.3, 85.5",
    incidencia: "INC-VOT-02",
    plantilla: "T-02",
    paraules: ["cens", "llista", "inscrit", "certificacio"],
  },
  {
    id: "VOT-CORREU",
    titol: "Vota presencialment algú marcat amb «C» (vot per correu)",
    dret: "Qui ha demanat el vot per correu no pot votar presencialment: hi ha risc de doble vot.",
    passos: ["Exigeix que no voti.", "Si vota, protesta i demana que consti a l'acta (T-02, fragment INC-VOT-03).", "A les 20:00, vigila si arriba també el seu vot per correu (COR-08)."],
    base: "LOREG 72, 73.1, 142",
    incidencia: "INC-VOT-03",
    plantilla: "T-02",
    paraules: ["correu", "c", "doble", "vot"],
  },
  {
    id: "IDENTITAT",
    titol: "Dubto de la identitat d'un elector",
    dret: "Com a interventor pots comprovar la identitat; la mesa decideix per majoria. Suscitar dubtes sense motiu racional és delicte.",
    passos: ["Formula el dubte públicament en el moment.", "La mesa decideix a la vista de documents i testimonis.", "Si creus que s'ha resolt malament, protesta (T-02)."],
    base: "LOREG 85.4, 139.4",
    incidencia: "INC-VOT-05",
    plantilla: "T-02",
    paraules: ["identitat", "dni", "document", "suplantacio"],
  },
  {
    id: "DISCAPACITAT",
    titol: "Una persona amb discapacitat vol votar",
    dret: "Tota persona inscrita pot votar, amb acompanyant o mitjà material si cal. No es pot impedir mai.",
    passos: ["No obstaculitzis el vot.", "Si creus que el vot no és lliure, només pots fer-ho constar a l'acta identificant pel núm. de DNI.", "Si la mesa impedeix votar-la, protesta (INC-VOT-09)."],
    base: "LOREG 3 (LO 2/2018); Instr. JEC 7/2019",
    incidencia: "INC-VOT-09",
    plantilla: "T-02",
    paraules: ["discapacitat", "acompanyant", "ajuda"],
  },
  {
    id: "PROPAGANDA",
    titol: "Hi ha propaganda o grups a la porta",
    dret: "Està prohibida la propaganda i els grups que dificultin l'accés al local i a les immediacions.",
    passos: ["Demana al president que actuï (pot requerir la força pública, art. 92).", "Si persisteix, protesta (T-02) i avisa el coordinador (notari, JEZ).", "Si hi ha coacció, és delicte: T-05 i denúncia."],
    base: "LOREG 92, 93, 144, 146",
    incidencia: "INC-VOT-10",
    plantilla: "T-02",
    paraules: ["propaganda", "porta", "grups", "coaccio", "cartells"],
  },
  {
    id: "VOT-NUL",
    titol: "Discuteixen si un vot és nul o vàlid",
    dret: "Pots demanar examinar la papereta i reclamar la qualificació: la papereta reclamada es conserva i s'adjunta a l'acta.",
    passos: ["Demana examinar la papereta (95.5).", "Consulta l'assistent «És vàlid?».", "Si la mesa la qualifica malament, reclama (T-03): no deixis que es destrueixi."],
    base: "LOREG 95.5, 96, 97.3",
    incidencia: "INC-ESC-05",
    plantilla: "T-03",
    paraules: ["nul", "valid", "blanc", "papereta", "dubtosa"],
  },
  {
    id: "COPIA-ACTA",
    titol: "No em donen còpia de l'acta",
    dret: "Tens dret a còpia de l'acta de constitució (1 per partit), d'escrutini (1 per candidatura) i de sessió (gratuïta i immediata).",
    passos: ["Demana-la citant l'article (83.1, 98.1 o 99.2).", "Si es nega o la demora, protesta per duplicat (T-01).", "Fes foto de l'acta exposada a l'entrada (és pública)."],
    base: "LOREG 83.1, 98.1, 99.2, 139.3",
    incidencia: "INC-ACT-05",
    plantilla: "T-01",
    paraules: ["copia", "acta", "nega", "sessio", "escrutini"],
  },
  {
    id: "PROTESTA-NO-CONSTA",
    titol: "No volen que la meva protesta consti a l'acta",
    dret: "La mesa ha de consignar sumàriament totes les reclamacions i protestes a l'acta de sessió. Negar-s'hi és delicte (139.6).",
    passos: ["Dicta el text exacte de la protesta (T-02).", "Si es nega, presenta la protesta per duplicat (T-06): un exemplar al sobre 1 i l'altre a la Junta.", "Signa igualment l'acta i avisa el coordinador."],
    base: "LOREG 99.1, 139.6",
    incidencia: "INC-ACT-06",
    plantilla: "T-06",
    paraules: ["protesta", "consta", "acta", "sessio", "nega"],
  },
  {
    id: "RECOMPTE-DIFERENT",
    titol: "El meu recompte no coincideix amb el de la mesa",
    dret: "Pots demanar la revisió de les piles abans que es destrueixin les paperetes, i reclamar.",
    passos: ["Demana revisar les piles abans de la destrucció.", "Si es nega, protesta contra l'escrutini (T-04) amb les xifres.", "Passa l'acta per la validació de l'app abans de signar."],
    base: "LOREG 97",
    incidencia: "INC-ESC-09",
    plantilla: "T-04",
    paraules: ["recompte", "diferencia", "piles", "escrutini"],
  },
  {
    id: "ACTA-NO-QUADRA",
    titol: "L'acta no quadra (la suma no dona)",
    dret: "L'acta ha de quadrar: votants = nuls + blancs + vots a candidatures. Signa-la igualment però fes constar la discrepància.",
    passos: ["Demana'n la correcció abans de signar.", "Si no es corregeix, signa i fes constar la discrepància a l'acta de sessió (T-04).", "Envia l'acta tal com és des de l'app: la veritat és el paper."],
    base: "LOREG 99.1, 105.4, 106.1",
    incidencia: "INC-ACT-02",
    plantilla: "T-04",
    paraules: ["suma", "acta", "error", "aritmetic", "quadra"],
  },
  {
    id: "VOTAR-INTERVENTOR",
    titol: "On voto jo, com a interventor?",
    dret: "Votes a la mesa on estàs acreditat si és de la teva circumscripció en totes les eleccions; si no, has de votar per correu (abans de T-10).",
    passos: ["Comprova-ho a la fitxa de la teva assignació.", "Si no pots votar a la mesa, demana el vot per correu a temps.", "A la mesa, votes al final, després del vot per correu, amb els membres de la mesa (88.3)."],
    base: "LOREG 79.1, 88.3; Instr. JEC 1/2019",
    incidencia: null,
    plantilla: null,
    paraules: ["votar", "correu", "interventor", "on"],
  },
  {
    id: "APODERAT",
    titol: "Soc apoderat: què puc fer?",
    dret: "Pots entrar a qualsevol local i mesa de la circumscripció, observar, reclamar i demanar còpies. Fas les funcions d'interventor només si no n'hi ha cap de la candidatura (79.4).",
    passos: ["Identifica't amb la credencial d'apoderat.", "Si falta l'interventor, cobreix la mesa (79.4) i avisa el coordinador.", "No signes les actes de la mesa."],
    base: "LOREG 76, 77, 79.4",
    incidencia: null,
    plantilla: null,
    paraules: ["apoderat", "cobrir", "mesa", "funcions"],
  },
  {
    id: "NOTARI",
    titol: "Necessito un notari",
    dret: "Els notaris han d'estar a disposició dels partits el dia de la votació i poden donar fe de qualsevol fet que no afecti el secret del vot.",
    passos: ["Avisa el coordinador: té el directori de notaris de guàrdia.", "Fes servir la plantilla T-11."],
    base: "LOREG 91.3, 91.5",
    incidencia: null,
    plantilla: "T-11",
    paraules: ["notari", "fe", "acta notarial"],
  },
  {
    id: "FOTOS",
    titol: "Puc fer fotos?",
    dret: "Mai d'electors, de la cabina ni de paperetes en mans d'electors. Sí de l'acta exposada a l'entrada i, amb permís del president, de les actes i sobres.",
    passos: ["No fotografiïs persones votant (secret del vot).", "Fes foto de l'acta d'escrutini a l'entrada i de les còpies.", "Les fotos d'actes són d'ús intern: no les publiquis a xarxes."],
    base: "LOREG 86.1, 87, 98.1",
    incidencia: null,
    plantilla: null,
    paraules: ["foto", "fotos", "camera", "mobil", "secret"],
  },
];

/** Cerca local (sense connexió) per títol, text i paraules clau. */
export function cercaGuia(q: string): FitxaGuia[] {
  const t = normalitzaText(q);
  if (!t) return GUIA;
  const termes = t.split(" ").filter((x) => x.length >= 2);
  return GUIA.map((f) => {
    const hay = normalitzaText([f.titol, f.dret, ...f.passos, ...f.paraules].join(" "));
    const punts = termes.reduce((a, x) => a + (hay.includes(x) ? 1 : 0) + (f.paraules.some((p) => normalitzaText(p) === x) ? 2 : 0), 0);
    return { f, punts };
  })
    .filter((x) => x.punts > 0)
    .sort((a, b) => b.punts - a.punts)
    .map((x) => x.f);
}
