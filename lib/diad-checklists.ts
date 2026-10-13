/**
 * Dia D — checklists per fase (A-funcional §3). PUR: dades + filtres.
 *
 * Els `id` són estables (es desen a DiaDChecklistResposta.itemId): no es poden
 * reanomenar; si un ítem canvia de sentit, cal un id nou.
 * `critic` (★) = bloqueja passar a la fase següent fins que es marqui o es registri una incidència.
 * "Si falla" implica sempre: explicar-ho al president citant l'article, demanar que consti
 * a l'acta de sessió, registrar-ho a l'app i escalar segons la gravetat.
 */

import type { DiaDFase, DiaDTipusEleccio } from "@prisma/client";

/** Àmbit d'aplicació: TOT, MUN, PAR, GEN (Congrés+Senat), CON, SEN, EUR, CONCURRENTS */
export type AmbitEleccio = "TOT" | "MUN" | "PAR" | "GEN" | "CON" | "SEN" | "EUR" | "CONCURRENTS";

export type SeccioChecklist = "PRE" | "CON" | "OBE" | "VOT" | "TAN" | "COR" | "VMI" | "ESC" | "ACT" | "SOB" | "POS" | "CERA";

export interface ItemChecklist {
  id: string;
  seccio: SeccioChecklist;
  fase: DiaDFase;
  text: string;
  eleccions: AmbitEleccio[];
  base: string;
  siFalla: string | null;
  /** Codi del catàleg d'incidències associat (lib/diad-incidencies.ts) */
  incidencia: string | null;
  critic: boolean;
  /** Recordatori periòdic (minuts), p. ex. revisar paperetes */
  recordatoriMinuts?: number;
}

export const SECCIONS_CHECKLIST: Record<SeccioChecklist, { titol: string; fase: DiaDFase; horari: string }> = {
  PRE: { titol: "Preparació", fase: "PREPARACIO", horari: "T-7 … T-1" },
  CON: { titol: "Constitució de la mesa", fase: "CONSTITUCIO", horari: "8:00-9:00" },
  OBE: { titol: "Obertura", fase: "OBERTURA", horari: "9:00" },
  VOT: { titol: "Durant la votació", fase: "VOTACIO", horari: "9:00-20:00" },
  TAN: { titol: "Tancament de la votació", fase: "TANCAMENT", horari: "20:00" },
  COR: { titol: "Vot per correu", fase: "VOT_CORREU", horari: "Després de les 20:00" },
  VMI: { titol: "Vot de la mesa i dels interventors", fase: "VOT_CORREU", horari: "Després del vot per correu" },
  ESC: { titol: "Escrutini a la mesa", fase: "ESCRUTINI", horari: "Després del tancament" },
  ACT: { titol: "Actes", fase: "ACTES", horari: "Final de l'escrutini" },
  SOB: { titol: "Documentació i lliurament de sobres", fase: "LLIURAMENT", horari: "Final de la jornada" },
  POS: { titol: "Post-escrutini", fase: "POSTERIOR", horari: "T+1 … proclamació" },
  CERA: { titol: "Mesa CERA a l'escrutini general", fase: "POSTERIOR", horari: "Dia de l'escrutini general, 8:00" },
};

/** Ordre de les fases (per a la UI i per bloquejar fases). */
export const ORDRE_FASES: DiaDFase[] = ["PREPARACIO", "CONSTITUCIO", "OBERTURA", "VOTACIO", "TANCAMENT", "VOT_CORREU", "ESCRUTINI", "ACTES", "LLIURAMENT", "POSTERIOR"];

type Fila = [id: string, text: string, eleccions: string, base: string, siFalla: string | null, incidencia: string | null, critic?: boolean, recordatoriMinuts?: number];

function crea(seccio: SeccioChecklist, files: Fila[]): ItemChecklist[] {
  return files.map(([id, text, el, base, siFalla, incidencia, critic, recordatoriMinuts]) => ({
    id,
    seccio,
    fase: SECCIONS_CHECKLIST[seccio].fase,
    text,
    eleccions: el.split(",").map((x) => x.trim()) as AmbitEleccio[],
    base,
    siFalla,
    incidencia,
    critic: !!critic,
    ...(recordatoriMinuts ? { recordatoriMinuts } : {}),
  }));
}

export const CHECKLISTS: ItemChecklist[] = [
  ...crea("PRE", [
    ["PRE-01", "Tinc la credencial original d'interventor (part 2 del talonari) o la credencial d'apoderat expedida per notari/JEZ", "TOT", "76.2, 78.2", "Contactar el coordinador; si és interventor i ja ha passat el T-3, passa a ser apoderat (si s'ha formalitzat)", null, true],
    ["PRE-02", "Porto el DNI, passaport o carnet de conduir original", "TOT", "76.3, 85.1", "Sense document original no et pots acreditar", null, true],
    ["PRE-03", "Conec el local, la secció i la mesa (codi prov-mun-districte-secció-mesa) i l'adreça", "TOT", "—", "Consulta l'app", null, true],
    ["PRE-04", "Sé on votaré: a la mesa on estic acreditat (si és de la meva circumscripció en totes les eleccions) o ja he votat per correu", "TOT", "79.1; Instr. JEC 1/2019", "Si no pots votar a la mesa ni has demanat el vot per correu abans de T-10, perds el vot: avisa", null, true],
    ["PRE-05", "He fet la formació i el test de l'app (≥80%)", "TOT", "—", "Repeteix el mòdul", null],
    ["PRE-06", "Porto un adhesiu identificatiu discret (sigles + «Interventor/Apoderat») i cap roba amb símbols", "TOT", "93; acords JEC 15/06/2016 i 24/11/2017", "Treu-te'l", null],
    ["PRE-07", "Porto paperetes oficials de la candidatura de reserva", "TOT", "84.4", "Demana'n al coordinador de local", null],
    ["PRE-08", "Porto plantilles impreses (protestes per duplicat), bolígraf, llibreta, rellotge, mòbil carregat i bateria externa", "TOT", "83.3", null, null],
    ["PRE-09", "Tinc el telèfon de la JEZ, del coordinador de local, de zona i del war room, i el del notari de guàrdia de la zona", "TOT", "91.5", null, null],
    ["PRE-10", "Tinc carregada a l'app la plantilla de l'acta d'escrutini de la meva mesa (candidatures en ordre, electors censats)", "TOT", "—", "Sincronitza abans de sortir de casa (mode sense connexió)", null],
    ["PRE-11", "He acordat amb l'altre interventor de la mesa els torns i que tots dos serem a l'escrutini", "TOT", "79.3", "El coordinador assigna els torns", null],
    ["PRE-12", "Conec el llindar (5%) i el nombre de regidors del municipi; si és un municipi de ≤250 habitants, sé que és llista oberta", "MUN", "179, 180, 184", "Revisa la fitxa del municipi", null],
    ["PRE-13", "Si he de fer d'interventor al vot CERA a l'escrutini general, tinc la credencial específica", "PAR,GEN,EUR", "75.10", "La coordinació en fa el nomenament", null],
    ["PRE-14", "He signat el compromís de confidencialitat i ús de dades", "TOT", "RGPD art. 5 i 32", "Sense compromís no es dona accés a les dades", null],
  ]),
  ...crea("CON", [
    ["CON-01", "He arribat al local abans de les 8:00 i he fet el check-in a l'app", "TOT", "82", "Si són més de les 8:15 i no hi ets, el war room activa un suplent o un apoderat", "INC-CON-07", true],
    ["CON-02", "He presentat la credencial i el DNI al president entre les 8:00 i les 8:30 i l'ha numerada per ordre de presentació", "TOT", "82.1-2", "Exigeix la possessió: si dubta de l'autenticitat o no té talons, t'ha de donar possessió si ho exigeixes, fent constar la reserva a l'acta (82.1)", "INC-CON-01", true],
    ["CON-03", "La mesa té els talons de la nostra candidatura (còpies de nomenament)", "TOT", "78.2, 82.3", "Si no els té: possessió amb reserva; la credencial quedarà al sobre 1", "INC-CON-02"],
    ["CON-04", "Hi ha president i 2 vocals (titulars o suplents per l'ordre legal)", "TOT", "80.2-3", "Si en falten, la JEZ designa (pot designar electors presents): vigila que no se salti l'ordre de substitució", "INC-CON-03", true],
    ["CON-05", "Cap membre de la mesa és candidat", "TOT", "27.1", "Protesta i comunicació a la JEZ", "INC-CON-04"],
    ["CON-06", "Hi ha una urna per elecció, tancada, precintada i buida, identificada amb el sobre de l'elecció", "TOT", "81.1-3", "Comunica-ho a la JEZ; si no hi ha precinte, que es tanqui amb qualsevol mitjà i que consti a l'acta", "INC-CON-05", true],
    ["CON-07", "Hi ha cabina a la mateixa sala, entre l'entrada i la mesa", "TOT", "81.1, 86.2", "Reclama-ho a la JEZ", "INC-CON-05", true],
    ["CON-08", "A la cabina o a prop hi ha paperetes de TOTES les candidatures (especialment la nostra) i sobres suficients, del model oficial i en l'ordre de proclamació", "TOT", "81.2-3", "Aporta paperetes de reserva (84.4); si no n'hi ha, el president avisa la JEZ", "INC-CON-06", true],
    ["CON-09", "Les paperetes de la candidatura són correctes (sigles, logotip, noms i ordre dels candidats, circumscripció)", "TOT", "70, 96", "Retira-les i substitueix-les; avisa el war room de seguida (pot afectar moltes meses)", "INC-CON-06"],
    ["CON-10", "La mesa té la llista del cens (amb marques «C» i apèndixs), el carrerer exposat, els impresos d'actes, la llista numerada, certificats de vot i 3 sobres per elecció", "TOT", "85, 86, 100", "Avisa la JEZ a través del representant de l'Administració", "INC-CON-05"],
    ["CON-11", "Hi ha la llista específica del cens d'estrangers (UE / tractat), si escau", "MUN,EUR", "176", "Que consti a l'acta", "INC-CON-05"],
    ["CON-12", "Si hi ha electors amb vot accessible (braille), la mesa té els maletins", "PAR,GEN,EUR", "87.2", "Comunica-ho a la JEZ abans de les 9:00", "INC-CON-05"],
    ["CON-13", "Consta a l'acta de constitució la composició de la mesa i el meu nom com a interventor", "TOT", "83.2", "Exigeix-ne la correcció", "INC-CON-08", true],
    ["CON-14", "He signat l'acta de constitució", "TOT", "83.1", null, null, true],
    ["CON-15", "He obtingut la còpia de l'acta de constitució (1 per partit), o l'ha obtinguda un altre company", "TOT", "83.1, 83.4", "Si es nega o la demora: protesta per duplicat (83.3) — plantilla T-01", "INC-CON-09", true],
    ["CON-16", "He fet una foto de l'acta de constitució i l'he pujada a l'app", "TOT", "—", "Torna-ho a intentar en mode sense connexió", null],
    ["CON-17", "No hi ha propaganda al local ni a les immediacions (cartells, grups, repartiment de paperetes a la porta)", "TOT", "93", "Demana al president que actuï; si no, protesta", "INC-VOT-10"],
    ["CON-18", "El local és accessible i està senyalitzat", "TOT", "91.2", "Que consti a l'acta", "INC-CON-10"],
  ]),
  ...crea("OBE", [
    ["OBE-01", "La votació comença a les 9:00 amb «Comença la votació»", "TOT", "84.1", "Anota l'hora real; si la mesa no està constituïda a les 10:00, la JEZ convoca nova votació (80.5)", "INC-OBE-01", true],
    ["OBE-02", "Qualsevol suspensió és per força major i amb escrit raonat del president a la JEP", "TOT", "84.2-3", "Protesta i demana còpia de l'escrit", "INC-OBE-02"],
    ["OBE-03", "He marcat a l'app «votació iniciada» amb l'hora", "TOT", "—", null, null],
  ]),
  ...crea("VOT", [
    ["VOT-01", "Cada elector s'identifica amb DNI, passaport o carnet de conduir amb foto (originals; s'admeten caducats i el carnet de l'app miDGT; estrangers: targeta de residència o document del seu país) — mai fotocòpies", "TOT", "85.1; manual 2023", "Si s'admet sense document vàlid: reclamació a l'acta", "INC-VOT-01", true],
    ["VOT-02", "L'elector figura a la llista del cens de la mesa, o porta certificació censal específica d'alta o sentència (la targeta censal NO serveix)", "TOT", "85.1, 85.3, 85.5", "Reclamació; si vota igualment, anota el número de llista (mai el nom a l'app)", "INC-VOT-02", true],
    ["VOT-03", "Ningú marcat amb «C» (vot per correu) vota presencialment", "TOT", "72, 73.1", "Exigeix que no voti; si vota, protesta (risc de doble vot)", "INC-VOT-03", true],
    ["VOT-04", "Ningú acreditat com a interventor a una altra mesa (hi ha còpia de la seva credencial) vota en aquesta", "TOT", "78.2", "Exigeix que no voti; si vota, protesta", "INC-VOT-03", true],
    ["VOT-05", "Ningú vota dues vegades ni en nom d'un altre", "TOT", "86.3, 142", "Protesta i demana al president que passi el tant de culpa", "INC-VOT-04", true],
    ["VOT-06", "Els dubtes d'identitat els decideix la mesa per majoria a la vista de documents i testimonis", "TOT", "85.4", "Formula la reclamació públicament en el moment", "INC-VOT-05"],
    ["VOT-07", "El president no amaga el sobre, diu el nom en veu alta i «vota», i és l'elector qui el diposita a l'urna", "TOT", "86.3", "Protesta immediata", "INC-VOT-06", true],
    ["VOT-08", "Els vocals anoten cada votant a la llista numerada amb el número del cens (o la indicació de certificació)", "TOT", "86.4", "Demana'n la correcció", "INC-VOT-07", true],
    ["VOT-09", "Porto el comptador de votants a l'app (botó +1), sense desar cap nom", "TOT", "86.4", null, null],
    ["VOT-10", "La cabina és utilitzable i ningú hi entra acompanyant l'elector, excepte electors que no saben llegir o amb discapacitat que trien persona de confiança", "TOT", "86.2, 87.1", "Protesta per vulneració del secret", "INC-VOT-08", true],
    ["VOT-11", "La mesa admet el vot de qualsevol persona inscrita amb discapacitat; si algú creu que el vot no és lliure, només ho pot fer constar (pel núm. de DNI), mai impedir-lo", "TOT", "3 LOREG (LO 2/2018); Instr. JEC 7/2019", "No obstaculitzis mai el vot; només constància si escau", "INC-VOT-09", true],
    ["VOT-12", "Les paperetes de la candidatura són presents i completes a la cabina (revisa cada 30-60 min) i no estan tapades, amagades ni barrejades", "TOT", "81.2, 84.4", "Reposa-les amb paperetes oficials pròpies; si no en tens i en falten, el president ha d'interrompre la votació (màx. 1 h, prorrogada)", "INC-VOT-11", true, 45],
    ["VOT-13", "No hi ha paperetes d'altres eleccions o municipis barrejades", "TOT", "96.1", "Retira-les", "INC-VOT-11"],
    ["VOT-14", "La mesa té sempre almenys 2 membres presents", "TOT", "89", "Que consti a l'acta", "INC-VOT-12"],
    ["VOT-15", "No hi ha propaganda, grups, coaccions ni persones dificultant l'accés (dins ni a les immediacions)", "TOT", "93, 146", "Demana actuació al president (pot requerir la força pública, 92); si persisteix, notari i JEZ", "INC-VOT-10"],
    ["VOT-16", "No es fan fotografies ni vídeos de l'elector votant, de la cabina o de paperetes triades", "TOT", "86.1", "Demana al president que ho impedeixi", "INC-VOT-08"],
    ["VOT-17", "Cap autoritat impedeix l'entrada o la permanència d'interventors o apoderats", "TOT", "77, 146.1.c", "Notari + JEZ + denúncia (és delicte)", "INC-VOT-13"],
    ["VOT-18", "El relleu amb l'altre interventor es fa sense deixar la mesa sense ningú", "TOT", "79.3", "Avisa el coordinador de local", null],
    ["VOT-19", "He enviat la participació a les hores de control (darrer número de la llista numerada, mai noms)", "TOT", "—", "Envia-la en diferit", null],
    ["VOT-20", "Els electors estrangers voten només a les eleccions que els corresponen (UE: municipals i europees; tractat: només municipals)", "MUN,EUR", "176, 210", "Protesta", "INC-VOT-02"],
    ["VOT-21", "Si un elector s'absté en una de les eleccions concurrents, es marca la columna corresponent i després ja no hi pot votar", "CONCURRENTS", "Manual mesa", "Protesta", "INC-VOT-07"],
    ["VOT-22", "Correus porta el vot per correu a les 9:00 i successivament, i queda custodiat sense obrir fins a les 20:00", "TOT", "73.4, 88.2", "Protesta si s'obre abans o s'introdueix abans d'hora", "INC-COR-01"],
    ["VOT-23", "Les consultes alienes al vot es deriven a la JEZ", "TOT", "Manual mesa", null, null],
  ]),
  ...crea("TAN", [
    ["TAN-01", "A les 20:00 el president anuncia en veu alta el tancament i voten només els que són dins o a l'accés", "TOT", "88.1", "Si tanca abans: protesta (S1). Si admet gent arribada després: protesta", "INC-TAN-01", true],
    ["TAN-02", "Si hi ha hagut interrupció per manca de paperetes, la votació s'ha prorrogat el mateix temps", "TOT", "84.4", "Protesta", "INC-TAN-02"],
    ["TAN-03", "He anotat l'hora real de tancament i el nombre de votants presencials (darrer número de la llista)", "TOT", "—", null, null, true],
  ]),
  ...crea("COR", [
    ["COR-01", "El president obre un per un els sobres adreçats a la mesa i comprova que hi ha el certificat d'inscripció al cens i el sobre de votació", "TOT", "88.2, 73.3", "Protesta", "INC-COR-02", true],
    ["COR-02", "Si falta el certificat, el sobre es destrueix amb tot el contingut (ni vàlid ni nul)", "TOT", "88.2; manual", "Si s'introdueix igualment: protesta S1", "INC-COR-02", true],
    ["COR-03", "Es comprova que l'elector està inscrit al cens de la mesa", "TOT", "88.2", "Protesta", "INC-COR-03", true],
    ["COR-04", "No s'obre el sobre de votació: s'introdueix tancat a l'urna corresponent", "TOT", "88.2, 96.4", "Protesta S1", "INC-COR-04", true],
    ["COR-05", "Els vocals anoten cada votant per correu a la llista numerada", "TOT", "88.2", "Demana'n la correcció", "INC-VOT-07", true],
    ["COR-06", "He comptat els vots per correu introduïts i els destruïts (per a la validació aritmètica)", "TOT", "—", null, null],
    ["COR-07", "Les sol·licituds de reintegrament de despeses (vots de l'estranger) van al sobre 1", "TOT", "Manual mesa", null, null],
    ["COR-08", "Si un elector «C» ha votat presencialment i arriba també el seu vot per correu, cal fer-ho constar i aplicar el criteri de la JEZ", "TOT", "72, 142", "Truca a la JEZ i que consti a l'acta", "INC-COR-05"],
    ["COR-09", "Els sobres de correu arribats després de les 20:00 no s'introdueixen (van a la JEZ)", "TOT", "73.4", "Protesta", "INC-COR-06"],
  ]),
  ...crea("VMI", [
    ["VMI-01", "Voten els membres de la mesa i els interventors amb dret a votar-hi; dels interventors no censats a la mesa s'anota la secció i mesa on els correspondria", "TOT", "88.3; Instr. JEC 1/2019", "Demana'n la correcció", "INC-VMI-01", true],
    ["VMI-02", "Cap interventor de fora de la circumscripció (a municipals, d'un altre municipi) vota a la mesa", "TOT", "79.1", "Protesta (també contra interventors d'altres partits)", "INC-VMI-02", true],
    ["VMI-03", "He signat les llistes numerades al marge de cada full i sota l'últim nom", "TOT", "88.4", "Exigeix-ho (evita afegits posteriors)", "INC-VMI-03", true],
    ["VMI-04", "He anotat el nombre total de votants de la llista numerada (presencials + correu + mesa i interventors)", "TOT", "97.1", null, null],
  ]),
  ...crea("ESC", [
    ["ESC-01", "L'escrutini comença immediatament, és públic i no se suspèn (excepte força major)", "TOT", "95.1-2", "Protesta", "INC-ESC-01", true],
    ["ESC-02", "En eleccions concurrents s'escruta en l'ordre legal: Europees → Congrés → Senat → Locals → Autonòmiques", "CONCURRENTS", "95.3", "Protesta", "INC-ESC-02", true],
    ["ESC-03", "El president extreu els sobres un per un, llegeix en veu alta la candidatura i mostra cada papereta a vocals, interventors i apoderats", "TOT", "95.4", "Exigeix-ho; si s'escruta «en piles» sense mostrar-les: protesta S1", "INC-ESC-03", true],
    ["ESC-04", "Faig el recompte paral·lel a l'app papereta a papereta", "TOT", "—", "Si et perds, indica-ho i continua; demana el recompte de les piles al final", null, true],
    ["ESC-05", "Si dubto d'una papereta, demano examinar-la", "TOT", "95.5", "Si s'hi nega: protesta", "INC-ESC-04", true],
    ["ESC-06", "Les qualificacions de nul s'ajusten a l'art. 96 (assistent «És vàlid?»)", "TOT", "96; Instr. JEC 12/2007 mod. 1/2012", "Reclama sobre cada papereta mal qualificada: així es conserva (97.3)", "INC-ESC-05", true],
    ["ESC-07", "Les qualificacions de blanc s'ajusten a l'art. 96.5 (sobre sense papereta; candidatura retirada; al Senat, papereta sense marques)", "TOT", "96.5", "Reclama sobre cada papereta mal qualificada", "INC-ESC-05", true],
    ["ESC-08", "Els sobres oberts es conserven fins a confrontar-los amb la llista numerada", "TOT", "97.1", "Protesta", "INC-ESC-06", true],
    ["ESC-09", "El total de sobres és igual al total de votants anotats a la llista numerada", "TOT", "97.1", "Demana que consti la diferència exacta a l'acta de sessió", "INC-ESC-07", true],
    ["ESC-10", "Abans d'anunciar el resultat, el president pregunta si hi ha protestes i la mesa les resol per majoria", "TOT", "97.2", "Si no pregunta, protesta igualment i exigeix-ne la constància (art. 139.6)", "INC-ESC-08", true],
    ["ESC-11", "Es fa l'anunci en veu alta: electors, certificacions, votants, nuls, blancs i vots per candidatura", "TOT", "97.2", null, null, true],
    ["ESC-12", "El meu recompte coincideix amb l'anunci", "TOT", "—", "Si no: demana revisar les piles abans de destruir les paperetes i, si s'hi nega, reclama (les paperetes reclamades es conserven)", "INC-ESC-09", true],
    ["ESC-13", "Es destrueixen les paperetes en presència dels concurrents, excepte les nul·les i les reclamades, que es rubriquen i s'adjunten a l'acta", "TOT", "97.3", "Si es destrueixen paperetes reclamades: protesta S1", "INC-ESC-10", true],
    ["ESC-14", "[Municipis ≤250 hab.] Es compten els vots per candidat (màx. 2 o 4 marques; més marques = nul) i l'acta els ordena de més a menys", "MUN", "184", "Protesta", "INC-ESC-05"],
    ["ESC-15", "[Senat] Es compten els vots per candidat (màx. 3 marques); papereta sense marques = blanc", "SEN", "96.3, 96.5", "Protesta", "INC-ESC-05"],
    ["ESC-16", "[EMD] L'escrutini de l'entitat municipal descentralitzada va després del municipal", "MUN", "199.1; manual", null, null],
  ]),
  ...crea("ACT", [
    ["ACT-01", "L'acta d'escrutini conté electors censats, certificacions, votants, nuls, blancs i vots per candidatura", "TOT", "97.2, 98.1", "Demana'n la correcció abans de signar", "INC-ACT-01", true],
    ["ACT-02", "He passat l'acta d'escrutini per la validació aritmètica de l'app abans de signar", "TOT", "—", "Si hi ha error, demana'n la correcció; si no es corregeix, signa igualment però fes constar la discrepància a l'acta de sessió", "INC-ACT-02", true],
    ["ACT-03", "Els vots de la candidatura són a la seva fila (no intercanviats amb l'anterior o la posterior)", "TOT", "—", "Correcció immediata", "INC-ACT-03", true],
    ["ACT-04", "L'original de l'acta d'escrutini es fixa a l'entrada del local", "TOT", "98.1", "Protesta", "INC-ACT-04", true],
    ["ACT-05", "He obtingut còpia de l'acta d'escrutini (1 per candidatura) i n'he fet una foto nítida sencera", "TOT", "98.1", "Si es nega: protesta (139.3/139.6). Fes foto de l'acta exposada a l'entrada (és pública)", "INC-ACT-05", true],
    ["ACT-06", "L'acta de sessió recull les dades, els interventors votants no censats, totes les reclamacions i protestes, les resolucions motivades i els incidents d'ordre", "TOT", "99.1, 94", "Dicta el text de la protesta (plantilla); si es nega: protesta per duplicat i remissió a la Junta (T-06)", "INC-ACT-06", true],
    ["ACT-07", "Les dades numèriques de l'acta de sessió coincideixen amb les de l'acta d'escrutini", "TOT", "99.1", "Demana'n la correcció", "INC-ACT-07", true],
    ["ACT-08", "He signat l'acta de sessió", "TOT", "99.1", null, null, true],
    ["ACT-09", "He obtingut còpia de l'acta de sessió (gratuïta i immediata) i n'he fet una foto", "TOT", "99.2", "Protesta (139.3)", "INC-ACT-05", true],
    ["ACT-10", "Les còpies són llegibles (les autocopiatives de sota poden quedar borroses: cal repassar els números)", "TOT", "—", "Demana que es repassin i es rubriquin", null],
    ["ACT-11", "A les meses amb tauleta (MAE), l'acta impresa coincideix amb el que s'ha introduït i s'ha transmès", "TOT", "—", "Que consti a l'acta", "INC-ACT-08"],
    ["ACT-12", "L'acta lliurada al representant de l'Administració és idèntica a la nostra còpia", "TOT", "98.2", "Que consti a l'acta i avisa el war room", "INC-ACT-09"],
  ]),
  ...crea("SOB", [
    ["SOB-01", "Al sobre 1 hi van: actes originals, llista numerada de votants, paperetes nul·les i reclamades, llista del cens, certificacions i nomenaments d'interventors", "TOT", "100.2; 82.3", "Exigeix-ho", "INC-SOB-01", true],
    ["SOB-02", "Als sobres 2 i 3 hi van còpies de l'acta de constitució i de l'acta de sessió", "TOT", "100.3", "Exigeix-ho", "INC-SOB-01", true],
    ["SOB-03", "Els sobres es tanquen i els signen president, vocals i interventors creuant la solapa — jo també", "TOT", "100.4", "Exigeix signar", "INC-SOB-02", true],
    ["SOB-04", "He fet foto dels sobres tancats i signats", "TOT", "—", null, null],
    ["SOB-05", "(Recomanat) Acompanyo el president al jutjat amb els sobres 1 i 2", "TOT", "101.1", "Si no és possible, anota l'hora de sortida", null],
    ["SOB-06", "El jutjat expedeix rebut amb dia i hora; n'he fet foto o he anotat l'hora", "TOT", "101.2", "Que consti", "INC-SOB-03"],
    ["SOB-07", "Un vocal es queda fins al lliurament del sobre 3 a Correus", "TOT", "102.1", "Que consti", "INC-SOB-04"],
    ["SOB-08", "He fet el check-out a l'app: actes pujades, recompte enviat i còpies en paper lliurades al coordinador (cadena de custòdia)", "TOT", "105.3", "El coordinador les recull l'endemà", null, true],
  ]),
  ...crea("POS", [
    ["POS-01", "El war room ha conciliat totes les actes pròpies amb els resultats provisionals per mesa i ha generat la llista de discrepàncies", "TOT", "—", null, null, true],
    ["POS-02", "Les còpies en paper de les actes estan custodiades i escanejades (hash), organitzades per mesa", "TOT", "105.3", null, null, true],
    ["POS-03", "Hi ha apoderats acreditats davant la Junta escrutadora per a l'escrutini general", "TOT", "104.1", "Formalitzar el poder", null, true],
    ["POS-04", "Hi ha interventors designats per a la mesa CERA a les 8:00 del dia de l'escrutini general", "PAR,GEN,EUR", "75.10", null, null, true],
    ["POS-05", "Durant l'escrutini general: observacions puntuals sobre l'exactitud de les dades llegides; aportar la còpia si falta el sobre", "TOT", "105-106", "Plantilla T-07", "INC-POS-01", true],
    ["POS-06", "Vigilar que no es computin actes amb més votants que electors o actes dobles i diferents, excepte error material", "TOT", "105.4", "Observació / reclamació", "INC-POS-02", true],
    ["POS-07", "Presentar les reclamacions dins d'1 dia (europees, 2), només sobre incidències que constin a les actes", "TOT", "108.2, 223.2", "Plantilla T-08", null, true],
    ["POS-08", "Presentar recurs dins d'1 dia contra la resolució (per a la JEC)", "TOT", "108.3", "Plantilla T-09", null, true],
    ["POS-09", "Valorar el contenciós electoral (3 dies des de la proclamació) només si la irregularitat altera l'atribució d'escons", "TOT", "112-113", "Plantilla T-10 (esquelet per a l'advocat)", null],
    ["POS-10", "Demanar còpies certificades de l'acta d'escrutini general", "TOT", "108.7", null, null],
    ["POS-11", "Arxivar l'expedient i aplicar els terminis de supressió de dades personals", "TOT", "RGPD 5.1.e", null, null],
  ]),
  ...crea("CERA", [
    ["CERA-01", "Soc a la Junta a les 8:00 amb la credencial específica d'interventor per a la mesa CERA", "PAR,GEN,EUR", "75.10", "Contacta la coordinació", null, true],
    ["CERA-02", "Es comprova que cada sobre CERA prové d'un elector inscrit al CERA i no ha votat dues vegades", "PAR,GEN,EUR", "75.10-11", "Protesta i que consti a l'acta", "INC-POS-04", true],
    ["CERA-03", "L'escrutini del vot CERA és públic i les paperetes es mostren", "PAR,GEN,EUR", "75.11, 95.4", "Protesta", "INC-POS-04", true],
    ["CERA-04", "He obtingut còpia de l'acta de la mesa CERA i n'he fet una foto", "PAR,GEN,EUR", "75.11, 99.2", "Protesta", "INC-POS-04", true],
  ]),
];

const PER_ID = new Map(CHECKLISTS.map((i) => [i.id, i]));

export function itemChecklist(id: string): ItemChecklist | null {
  return PER_ID.get(id) ?? null;
}

/** Àmbits que apliquen a un tipus d'elecció. */
export function ambitsDeTipus(tipus: DiaDTipusEleccio): AmbitEleccio[] {
  switch (tipus) {
    case "MUNICIPALS":
      return ["TOT", "MUN"];
    case "PARLAMENT":
      return ["TOT", "PAR"];
    case "GENERALS":
      return ["TOT", "GEN", "CON", "SEN"];
    case "EUROPEES":
      return ["TOT", "EUR"];
    default:
      return ["TOT"];
  }
}

/**
 * Checklist aplicable a una elecció. `poblacio` treu ESC-14 si el municipi té més de 250 hab.;
 * `concurrents` inclou els ítems d'eleccions concurrents.
 */
export function checklistPerEleccio(tipus: DiaDTipusEleccio, opts: { concurrents?: boolean; poblacio?: number | null; fase?: DiaDFase } = {}): ItemChecklist[] {
  const ambits = new Set<AmbitEleccio>(ambitsDeTipus(tipus));
  if (opts.concurrents) ambits.add("CONCURRENTS");
  return CHECKLISTS.filter((i) => {
    if (!i.eleccions.some((e) => ambits.has(e))) return false;
    if (i.id === "ESC-14" && opts.poblacio != null && opts.poblacio > 250) return false;
    if (opts.fase && i.fase !== opts.fase) return false;
    return true;
  });
}

/** Ítems crítics d'una fase (bloquegen el pas a la següent). */
export function critics(items: readonly ItemChecklist[], fase: DiaDFase): ItemChecklist[] {
  return items.filter((i) => i.fase === fase && i.critic);
}
