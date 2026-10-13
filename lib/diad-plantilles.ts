/**
 * Dia D — plantilles de text (A-funcional §6), en català i castellà. PUR.
 *
 * Variables `{{clau}}`. Les variables sense valor es deixen com a línia per omplir a mà
 * ("________") perquè el text es pugui imprimir per duplicat, i es retornen a `pendents`.
 * Totes s'han de poder llegir/dictar, imprimir, exportar a PDF i copiar.
 */

import { codiMesa } from "./diad-core";
import { tipusIncidencia } from "./diad-incidencies";

export type Idioma = "ca" | "es";

export interface VariablePlantilla {
  clau: string;
  etiqueta: string;
  /** Valors suggerits (p. ex. constitució / escrutini / sessió) */
  opcions?: string[];
}

export interface Plantilla {
  id: string;
  titol: Record<Idioma, string>;
  /** Quan s'usa */
  us: string;
  base: string;
  /** Termini (si n'hi ha) */
  termini?: string;
  variables: VariablePlantilla[];
  text: Record<Idioma, string>;
}

const V = (clau: string, etiqueta: string, opcions?: string[]): VariablePlantilla => ({ clau, etiqueta, ...(opcions ? { opcions } : {}) });

const MESA_VARS = [V("seccio", "Secció"), V("mesa", "Mesa"), V("districte", "Districte"), V("municipi", "Municipi"), V("local", "Local")];
const PERSONA_VARS = [V("nom", "Nom i cognoms"), V("dni", "DNI"), V("rol", "Condició", ["interventor", "apoderat"]), V("candidatura", "Candidatura")];

export const PLANTILLES: Plantilla[] = [
  {
    id: "T-01",
    titol: { ca: "Protesta per negativa o demora a lliurar còpia d'acta", es: "Protesta por negativa o demora en la entrega de copia del acta" },
    us: "La Presidència no lliura (o retarda) la còpia de l'acta de constitució, d'escrutini o de sessió",
    base: "LOREG 83.3, 98.1, 99.2, 139.3, 139.6",
    variables: [...MESA_VARS, ...PERSONA_VARS, V("hora", "Hora"), V("tipusActa", "Acta", ["constitució", "escrutini", "sessió"]), V("article", "Article", ["83.1", "98.1", "99.2"]), V("fet", "Què ha passat", ["s'ha negat a lliurar-la", "n'ha demorat el lliurament", "no l'ha lliurada"]), V("junta", "Junta competent", ["de Zona de …", "Provincial de …"]), V("lloc", "Lloc"), V("data", "Data")],
    text: {
      ca: `PROTESTA (per duplicat)

Mesa electoral: Secció {{seccio}}, Mesa {{mesa}}, Districte {{districte}}, Municipi {{municipi}}. Local: {{local}}.

{{nom}}, amb DNI {{dni}}, en qualitat d'{{rol}} de la candidatura {{candidatura}}, degudament acreditat,

EXPOSO: Que a les {{hora}} h he sol·licitat a la Presidència d'aquesta Mesa la còpia de l'acta de {{tipusActa}} a què té dret aquesta candidatura d'acord amb l'article {{article}} de la LOREG, i que la Presidència {{fet}}.

FORMULO PROTESTA d'acord amb l'article 83.3 de la LOREG, i en sol·licito la unió d'un exemplar a l'expedient electoral. L'altre exemplar serà remès a la Junta Electoral {{junta}}, competent per a l'escrutini general.

Faig constar que negar, dificultar o retardar indegudament l'admissió de protestes i no expedir les actes en la forma i el moment previstos pot constituir delicte (art. 139.3 i 139.6 LOREG).

{{lloc}}, {{data}}, {{hora}} h.
Signatura del reclamant: ________          Rebut per la Mesa (signatura i hora): ________`,
      es: `PROTESTA (por duplicado)

Mesa electoral: Sección {{seccio}}, Mesa {{mesa}}, Distrito {{districte}}, Municipio {{municipi}}. Local: {{local}}.

{{nom}}, con DNI {{dni}}, en calidad de {{rol}} de la candidatura {{candidatura}}, debidamente acreditado,

EXPONGO: Que a las {{hora}} h he solicitado a la Presidencia de esta Mesa la copia del acta de {{tipusActa}} a la que tiene derecho esta candidatura de acuerdo con el artículo {{article}} de la LOREG, y que la Presidencia {{fet}}.

FORMULO PROTESTA de acuerdo con el artículo 83.3 de la LOREG, y solicito la unión de un ejemplar al expediente electoral. El otro ejemplar será remitido a la Junta Electoral {{junta}}, competente para el escrutinio general.

Hago constar que negar, dificultar o retrasar indebidamente la admisión de protestas y no expedir las actas en la forma y momento previstos puede constituir delito (art. 139.3 y 139.6 LOREG).

{{lloc}}, {{data}}, {{hora}} h.
Firma del reclamante: ________          Recibido por la Mesa (firma y hora): ________`,
    },
  },
  {
    id: "T-02",
    titol: { ca: "Reclamació o protesta perquè consti a l'acta de sessió", es: "Reclamación o protesta para que conste en el acta de sesión" },
    us: "Qualsevol irregularitat durant la jornada: es dicta perquè es consigni a l'acta de sessió",
    base: "LOREG 99.1",
    variables: [...PERSONA_VARS, V("hora", "Hora"), V("tipusEscrit", "Tipus", ["reclamació", "protesta"]), V("descripcio", "Fets (qui, què, quan, quantes vegades)"), V("article", "Article de la LOREG"), V("instruccio", "Instrucció JEC (opcional)"), V("peticio", "Què es demana", ["que la Mesa ho corregeixi", "que es faci constar", "que s'informi la Junta Electoral de Zona"])],
    text: {
      ca: `Text que es demana consignar a l'acta de sessió (art. 99.1 LOREG):

"A les {{hora}} h, {{nom}}, {{rol}} de la candidatura {{candidatura}}, formula {{tipusEscrit}} pels fets següents: {{descripcio}}. Considera que aquests fets vulneren l'article {{article}} de la LOREG {{instruccio}}. Sol·licita {{peticio}}."

"Resolució de la Mesa (per majoria): ________. Motivació: ________. Vots particulars: ________."

Si la Mesa es nega a consignar-ho, utilitza la plantilla T-06.`,
      es: `Texto que se solicita consignar en el acta de sesión (art. 99.1 LOREG):

"A las {{hora}} h, {{nom}}, {{rol}} de la candidatura {{candidatura}}, formula {{tipusEscrit}} por los hechos siguientes: {{descripcio}}. Considera que estos hechos vulneran el artículo {{article}} de la LOREG {{instruccio}}. Solicita {{peticio}}."

"Resolución de la Mesa (por mayoría): ________. Motivación: ________. Votos particulares: ________."

Si la Mesa se niega a consignarlo, utilice la plantilla T-06.`,
    },
  },
  {
    id: "T-03",
    titol: { ca: "Reclamació sobre la qualificació d'una papereta", es: "Reclamación sobre la calificación de una papeleta" },
    us: "La mesa qualifica malament una papereta (nul, blanc o vàlid): la reclamació fa que es conservi (97.3)",
    base: "LOREG 96, 97.3; Instr. JEC 12/2007 mod. 1/2012",
    variables: [...PERSONA_VARS, V("hora", "Hora"), V("eleccio", "Elecció"), V("qualificacioMesa", "Qualificació de la mesa", ["nul", "blanc", "vàlid a favor de …"]), V("descripcioPapereta", "Descripció física de la papereta"), V("qualificacioCorrecta", "Qualificació correcta"), V("numReclamacio", "Núm. de papereta reclamada (R-01…)")],
    text: {
      ca: `Reclamació {{numReclamacio}}

"A les {{hora}} h, durant l'escrutini de l'elecció {{eleccio}}, {{nom}}, {{rol}} de {{candidatura}}, reclama contra la qualificació com a {{qualificacioMesa}} de la papereta {{descripcioPapereta}}, en entendre que, d'acord amb l'article 96 de la LOREG i la Instrucció de la JEC 12/2007 (modificada per la 1/2012), ha de computar-se com a {{qualificacioCorrecta}}. Sol·licita que, d'acord amb l'article 97.3 de la LOREG, aquesta papereta no sigui destruïda, sigui rubricada pels membres de la Mesa i s'uneixi a l'acta i al sobre núm. 1."`,
      es: `Reclamación {{numReclamacio}}

"A las {{hora}} h, durante el escrutinio de la elección {{eleccio}}, {{nom}}, {{rol}} de {{candidatura}}, reclama contra la calificación como {{qualificacioMesa}} de la papeleta {{descripcioPapereta}}, al entender que, de acuerdo con el artículo 96 de la LOREG y la Instrucción de la JEC 12/2007 (modificada por la 1/2012), debe computarse como {{qualificacioCorrecta}}. Solicita que, de acuerdo con el artículo 97.3 de la LOREG, esta papeleta no sea destruida, sea rubricada por los miembros de la Mesa y se una al acta y al sobre núm. 1."`,
    },
  },
  {
    id: "T-04",
    titol: { ca: "Protesta contra l'escrutini", es: "Protesta contra el escrutinio" },
    us: "Abans de l'anunci del resultat: paperetes no mostrades, sobres ≠ votants, recompte diferent…",
    base: "LOREG 95.4, 97.1, 97.2, 99.1",
    variables: [...PERSONA_VARS, V("eleccio", "Elecció"), V("motius", "Motius (1. … 2. …)"), V("peticio", "Què es demana", ["la revisió del recompte abans de la destrucció de paperetes", "que es conservin les paperetes de la pila de …"])],
    text: {
      ca: `"Abans de l'anunci del resultat, {{nom}}, {{rol}} de {{candidatura}}, formula protesta contra l'escrutini de l'elecció {{eleccio}} pels motius següents: {{motius}}. Sol·licita {{peticio}} i que la protesta i la resolució motivada de la Mesa constin a l'acta de sessió (art. 99.1)."`,
      es: `"Antes del anuncio del resultado, {{nom}}, {{rol}} de {{candidatura}}, formula protesta contra el escrutinio de la elección {{eleccio}} por los motivos siguientes: {{motius}}. Solicita {{peticio}} y que la protesta y la resolución motivada de la Mesa consten en el acta de sesión (art. 99.1)."`,
    },
  },
  {
    id: "T-05",
    titol: { ca: "Escrit urgent a la Junta Electoral de Zona", es: "Escrito urgente a la Junta Electoral de Zona" },
    us: "El dia D, quan la Presidència no posa remei a fets greus (paperetes, accés d'interventors, propaganda…)",
    base: "LOREG 19, 20, 80.4, 81.4, 84.4",
    variables: [V("zona", "Junta Electoral de Zona"), V("nom", "Nom"), V("dni", "DNI"), V("rol", "Condició", ["representant", "apoderat"]), V("candidatura", "Candidatura"), V("eleccio", "Elecció"), V("data", "Data"), V("codi", "Codi de mesa"), V("local", "Local"), V("adreca", "Adreça"), V("fets", "Fets amb hores"), V("hora", "Hora d'avís a la Presidència"), V("adjunt", "Adjunt", ["s'adjunta còpia de la protesta", "s'adjunta acta notarial"]), V("articles", "Articles vulnerats"), V("articleCompetencia", "Article de competència", ["80.4", "81.4", "84.4", "19", "20"]), V("peticio", "Què es demana"), V("lloc", "Lloc")],
    text: {
      ca: `A LA JUNTA ELECTORAL DE ZONA DE {{zona}}

{{nom}}, amb DNI {{dni}}, {{rol}} de la candidatura {{candidatura}} a les eleccions {{eleccio}} de {{data}}, compareix i EXPOSA:

1. Que a la Mesa {{codi}} del local {{local}} ({{adreca}}) s'estan produint els fets següents: {{fets}}.
2. Que s'ha posat en coneixement de la Presidència de la Mesa a les {{hora}} h sense que s'hi hagi posat remei ({{adjunt}}).
3. Que aquests fets poden vulnerar {{articles}} de la LOREG.

Per tot això, SOL·LICITA que la Junta, en ús de les seves competències (art. {{articleCompetencia}} LOREG), acordi amb caràcter urgent {{peticio}} i que se'n doni trasllat al Ministeri Fiscal si escau.

{{lloc}}, {{data}}, {{hora}}. Signatura.`,
      es: `A LA JUNTA ELECTORAL DE ZONA DE {{zona}}

{{nom}}, con DNI {{dni}}, {{rol}} de la candidatura {{candidatura}} en las elecciones {{eleccio}} de {{data}}, comparece y EXPONE:

1. Que en la Mesa {{codi}} del local {{local}} ({{adreca}}) se están produciendo los hechos siguientes: {{fets}}.
2. Que se ha puesto en conocimiento de la Presidencia de la Mesa a las {{hora}} h sin que se haya puesto remedio ({{adjunt}}).
3. Que estos hechos pueden vulnerar {{articles}} de la LOREG.

Por todo ello, SOLICITA que la Junta, en uso de sus competencias (art. {{articleCompetencia}} LOREG), acuerde con carácter urgente {{peticio}} y que se dé traslado al Ministerio Fiscal si procede.

{{lloc}}, {{data}}, {{hora}}. Firma.`,
    },
  },
  {
    id: "T-06",
    titol: { ca: "Protesta per negativa a consignar reclamacions a l'acta de sessió", es: "Protesta por negativa a consignar reclamaciones en el acta de sesión" },
    us: "La Presidència no vol consignar una protesta o reclamació a l'acta de sessió",
    base: "LOREG 99.1, 139.6",
    variables: [...MESA_VARS, ...PERSONA_VARS, V("hora", "Hora"), V("textReclamacio", "Text de la reclamació formulada"), V("junta", "Junta competent"), V("lloc", "Lloc"), V("data", "Data")],
    text: {
      ca: `PROTESTA (per duplicat)

Mesa electoral: Secció {{seccio}}, Mesa {{mesa}}, Districte {{districte}}, Municipi {{municipi}}. Local: {{local}}.

{{nom}}, amb DNI {{dni}}, en qualitat d'{{rol}} de la candidatura {{candidatura}}, degudament acreditat,

EXPOSO: Que a les {{hora}} h he formulat a la Mesa la reclamació/protesta següent: «{{textReclamacio}}», i que la Presidència s'ha negat a consignar-la sumàriament a l'acta de la sessió, com exigeix l'article 99.1 de la LOREG.

FORMULO PROTESTA per duplicat, sol·licito que un exemplar s'uneixi a l'expedient electoral (sobre núm. 1) i en remetré l'altre a la Junta Electoral {{junta}} per a l'escrutini general. Faig constar l'article 139.6 de la LOREG.

{{lloc}}, {{data}}, {{hora}} h.
Signatura del reclamant: ________          Rebut per la Mesa (signatura i hora): ________`,
      es: `PROTESTA (por duplicado)

Mesa electoral: Sección {{seccio}}, Mesa {{mesa}}, Distrito {{districte}}, Municipio {{municipi}}. Local: {{local}}.

{{nom}}, con DNI {{dni}}, en calidad de {{rol}} de la candidatura {{candidatura}}, debidamente acreditado,

EXPONGO: Que a las {{hora}} h he formulado a la Mesa la reclamación/protesta siguiente: «{{textReclamacio}}», y que la Presidencia se ha negado a consignarla sumariamente en el acta de la sesión, como exige el artículo 99.1 de la LOREG.

FORMULO PROTESTA por duplicado, solicito que un ejemplar se una al expediente electoral (sobre núm. 1) y remitiré el otro a la Junta Electoral {{junta}} para el escrutinio general. Hago constar el artículo 139.6 de la LOREG.

{{lloc}}, {{data}}, {{hora}} h.
Firma del reclamante: ________          Recibido por la Mesa (firma y hora): ________`,
    },
  },
  {
    id: "T-07",
    titol: { ca: "Observació puntual a l'escrutini general", es: "Observación puntual en el escrutinio general" },
    us: "A l'escrutini general, la dada llegida no coincideix amb la nostra còpia d'acta",
    base: "LOREG 105.3, 106.1, 106.2",
    variables: [V("codi", "Codi de mesa"), V("camp", "Dada"), V("llegida", "Valor llegit"), V("nostra", "Valor de la nostra còpia"), V("tipusActa", "Acta", ["d'escrutini", "de sessió"]), V("sobre", "Sobre", ["1", "3"])],
    text: {
      ca: `"Senyor/a President/a, en relació amb la Mesa {{codi}}: la dada llegida de {{camp}} és {{llegida}}, mentre que la còpia de l'acta {{tipusActa}} lliurada a aquesta candidatura a la Mesa diu {{nostra}}. Sol·licitem que es comprovi amb el sobre {{sobre}} i, si escau, que s'esmeni com a error material o aritmètic (art. 106.1), i que aquesta observació consti a l'acta de la sessió de la Junta. Aportem la còpia original de l'acta (art. 105.3)."`,
      es: `"Señor/a Presidente/a, en relación con la Mesa {{codi}}: el dato leído de {{camp}} es {{llegida}}, mientras que la copia del acta {{tipusActa}} entregada a esta candidatura en la Mesa dice {{nostra}}. Solicitamos que se compruebe con el sobre {{sobre}} y, en su caso, que se subsane como error material o aritmético (art. 106.1), y que esta observación conste en el acta de la sesión de la Junta. Aportamos la copia original del acta (art. 105.3)."`,
    },
  },
  {
    id: "T-08",
    titol: { ca: "Reclamació a la Junta escrutadora", es: "Reclamación a la Junta escrutora" },
    us: "Després de l'escrutini general, sobre incidències que constin a les actes",
    base: "LOREG 108.2 (europees: 223.2)",
    termini: "1 dia (europees: 2 dies) des de l'escrutini general",
    variables: [V("junta", "Junta", ["DE ZONA", "PROVINCIAL"]), V("lloc", "Lloc de la Junta"), V("nom", "Nom"), V("rol", "Condició", ["representant", "apoderat"]), V("candidatura", "Candidatura"), V("eleccio", "Elecció"), V("data", "Data de les eleccions"), V("origen", "On consta", ["a l'acta de sessió de la Mesa …", "a l'acta de la sessió d'escrutini d'aquesta Junta"]), V("codi", "Codi de mesa"), V("fets", "Fets"), V("constancia", "On consta (acta, apartat)"), V("documents", "Documents adjunts"), V("fonaments", "Articles"), V("peticio", "Què es demana"), V("hashos", "Llistat de documents amb SHA-256")],
    text: {
      ca: `A LA JUNTA ELECTORAL {{junta}} DE {{lloc}}

{{nom}}, {{rol}} de la candidatura {{candidatura}}, en relació amb l'escrutini general de les eleccions {{eleccio}} de {{data}}, a l'empara de l'article 108.2 de la LOREG, dins de termini, formula RECLAMACIÓ sobre les incidències següents, totes recollides {{origen}}:

Primera. Mesa {{codi}}: {{fets}}. Consta a {{constancia}}. {{documents}}.

Fonaments: arts. {{fonaments}} LOREG.

Sol·licita: {{peticio}}.

Data, signatura.

Documents (amb empremta SHA-256):
{{hashos}}`,
      es: `A LA JUNTA ELECTORAL {{junta}} DE {{lloc}}

{{nom}}, {{rol}} de la candidatura {{candidatura}}, en relación con el escrutinio general de las elecciones {{eleccio}} de {{data}}, al amparo del artículo 108.2 de la LOREG, dentro de plazo, formula RECLAMACIÓN sobre las incidencias siguientes, todas recogidas {{origen}}:

Primera. Mesa {{codi}}: {{fets}}. Consta en {{constancia}}. {{documents}}.

Fundamentos: arts. {{fonaments}} LOREG.

Solicita: {{peticio}}.

Fecha, firma.

Documentos (con huella SHA-256):
{{hashos}}`,
    },
  },
  {
    id: "T-09",
    titol: { ca: "Recurs contra la resolució de la Junta", es: "Recurso contra la resolución de la Junta" },
    us: "La Junta desestima la reclamació: recurs per a la JEC",
    base: "LOREG 108.3",
    termini: "1 dia des de la notificació",
    variables: [V("junta", "Junta"), V("nom", "Nom"), V("rolRepresentant", "Representant", ["general", "de la candidatura"]), V("candidatura", "Candidatura"), V("dataResolucio", "Data de la resolució"), V("sentit", "Sentit", ["desestima", "estima parcialment"]), V("dataReclamacio", "Data de la reclamació"), V("fets", "Fets"), V("fonaments", "Fonaments de dret"), V("incidencia", "Incidència en el resultat"), V("peticio", "Petició")],
    text: {
      ca: `A LA JUNTA ELECTORAL {{junta}}, PER A LA JUNTA ELECTORAL CENTRAL

{{nom}}, representant {{rolRepresentant}} de {{candidatura}}, notificat de la resolució de {{dataResolucio}} que {{sentit}} la reclamació presentada el {{dataReclamacio}}, interposa RECURS a l'empara de l'article 108.3 de la LOREG.

Fets: {{fets}}.
Fonaments de dret: {{fonaments}}.
Incidència en el resultat: {{incidencia}}.

Sol·licita que s'elevi l'expedient a la JEC i que aquesta {{peticio}}.`,
      es: `A LA JUNTA ELECTORAL {{junta}}, PARA LA JUNTA ELECTORAL CENTRAL

{{nom}}, representante {{rolRepresentant}} de {{candidatura}}, notificado de la resolución de {{dataResolucio}} que {{sentit}} la reclamación presentada el {{dataReclamacio}}, interpone RECURSO al amparo del artículo 108.3 de la LOREG.

Hechos: {{fets}}.
Fundamentos de derecho: {{fonaments}}.
Incidencia en el resultado: {{incidencia}}.

Solicita que se eleve el expediente a la JEC y que esta {{peticio}}.`,
    },
  },
  {
    id: "T-10",
    titol: { ca: "Esquelet de recurs contenciós electoral (per a advocat)", es: "Esqueleto de recurso contencioso electoral (para abogado)" },
    us: "Només si la irregularitat altera l'atribució d'escons (113.2.d)",
    base: "LOREG 109-117",
    termini: "3 dies des de la proclamació",
    variables: [V("organ", "Òrgan", ["TSJ de Catalunya", "Tribunal Suprem"]), V("fets", "Fets"), V("fonaments", "Fonaments de dret"), V("peticio", "Petició"), V("annex", "Annex probatori (meses, actes, protestes, D'Hondt alternatiu)")],
    text: {
      ca: `RECURS CONTENCIÓS ELECTORAL — ESQUELET PER A L'ADVOCAT

Interposició davant la Junta en el termini de 3 dies des de la proclamació (art. 112.1 LOREG). Òrgan competent: {{organ}}.

Fets: {{fets}}
Fonaments de dret: {{fonaments}}
Petició (art. 113.2): {{peticio}}

Annex probatori: {{annex}}`,
      es: `RECURSO CONTENCIOSO ELECTORAL — ESQUELETO PARA EL ABOGADO

Interposición ante la Junta en el plazo de 3 días desde la proclamación (art. 112.1 LOREG). Órgano competente: {{organ}}.

Hechos: {{fets}}
Fundamentos de derecho: {{fonaments}}
Petición (art. 113.2): {{peticio}}

Anexo probatorio: {{annex}}`,
    },
  },
  {
    id: "T-11",
    titol: { ca: "Sol·licitud de presència notarial", es: "Solicitud de presencia notarial" },
    us: "El dia D, per donar fe de fets que no afecten el secret del vot",
    base: "LOREG 91.3, 91.5",
    variables: [V("rol", "Condició", ["apoderat", "representant"]), V("candidatura", "Candidatura"), V("local", "Local"), V("adreca", "Adreça"), V("codi", "Codi de mesa"), V("fets", "Fets")],
    text: {
      ca: `"Sr./Sra. Notari/ària: Com a {{rol}} de {{candidatura}}, i a l'empara de l'art. 91.3 i 91.5 de la LOREG, sol·licito la seva presència al local {{local}} ({{adreca}}), Mesa {{codi}}, per donar fe dels fets següents: {{fets}}, que no afecten el secret del vot."`,
      es: `"Sr./Sra. Notario/a: Como {{rol}} de {{candidatura}}, y al amparo del art. 91.3 y 91.5 de la LOREG, solicito su presencia en el local {{local}} ({{adreca}}), Mesa {{codi}}, para dar fe de los hechos siguientes: {{fets}}, que no afectan al secreto del voto."`,
    },
  },
];

const PER_ID = new Map(PLANTILLES.map((p) => [p.id, p]));

export function plantilla(id: string): Plantilla | null {
  return PER_ID.get(id) ?? null;
}

export const BUIT = "________";

/**
 * Emplena una plantilla. Les variables sense valor es deixen com a "________" i es
 * retornen a `pendents` (en l'ordre en què apareixen).
 */
export function emplenaPlantilla(
  id: string,
  vars: Record<string, string | number | null | undefined>,
  idioma: Idioma = "ca"
): { id: string; titol: string; text: string; pendents: string[] } | null {
  const p = PER_ID.get(id);
  if (!p) return null;
  return { id, titol: p.titol[idioma], ...emplenaText(p.text[idioma], vars) };
}

/** Substitueix `{{clau}}` en qualsevol text (també els fragments del catàleg d'incidències). */
export function emplenaText(text: string, vars: Record<string, string | number | null | undefined>): { text: string; pendents: string[] } {
  const pendents: string[] = [];
  const out = text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, clau: string) => {
    const v = vars[clau];
    if (v == null || String(v).trim() === "") {
      if (!pendents.includes(clau)) pendents.push(clau);
      return BUIT;
    }
    return String(v);
  });
  return { text: out, pendents };
}

export interface ContextPlantilla {
  persona?: { nom?: string | null; dni?: string | null; rol?: string | null };
  candidatura?: string | null;
  mesa?: { municipiIne: string; districte: string; seccio: string; mesa: string; municipiNom?: string | null } | null;
  colegi?: { nom?: string | null; adreca?: string | null } | null;
  eleccio?: { nom?: string | null; data?: Date | string | null } | null;
  ara?: Date;
  idioma?: Idioma;
}

const ROLS: Record<string, Record<Idioma, string>> = {
  INTERVENTOR: { ca: "interventor", es: "interventor" },
  INTERVENTOR_SUPLENT: { ca: "interventor", es: "interventor" },
  APODERAT: { ca: "apoderat", es: "apoderado" },
  COORDINADOR: { ca: "representant", es: "representante" },
};

/** Variables automàtiques a partir del context (mesa, persona, hora…). */
export function variablesDeContext(ctx: ContextPlantilla): Record<string, string> {
  const idioma = ctx.idioma ?? "ca";
  const ara = ctx.ara ?? new Date();
  const out: Record<string, string> = {};
  const set = (k: string, v: string | null | undefined) => {
    if (v != null && v !== "") out[k] = v;
  };
  set("nom", ctx.persona?.nom);
  set("dni", ctx.persona?.dni);
  if (ctx.persona?.rol) set("rol", ROLS[ctx.persona.rol]?.[idioma] ?? ctx.persona.rol.toLowerCase());
  set("candidatura", ctx.candidatura);
  if (ctx.mesa) {
    set("seccio", ctx.mesa.seccio);
    set("mesa", ctx.mesa.mesa);
    set("districte", ctx.mesa.districte);
    set("municipi", ctx.mesa.municipiNom ?? ctx.mesa.municipiIne);
    set("codi", codiMesa(ctx.mesa));
    set("lloc", ctx.mesa.municipiNom);
  }
  set("local", ctx.colegi?.nom);
  set("adreca", ctx.colegi?.adreca);
  set("eleccio", ctx.eleccio?.nom);
  const tz = { timeZone: "Europe/Madrid" } as const;
  set("hora", new Intl.DateTimeFormat("ca-ES", { ...tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ara));
  set("data", new Intl.DateTimeFormat(idioma === "es" ? "es-ES" : "ca-ES", { ...tz, day: "numeric", month: "long", year: "numeric" }).format(ara));
  return out;
}

/** Plantilla principal i descripció predefinida per a un codi d'incidència. */
export function plantillaPerIncidencia(codi: string): { plantillaId: string | null; fragment: string | null; article: string | null } {
  const t = tipusIncidencia(codi);
  if (!t) return { plantillaId: null, fragment: null, article: null };
  return { plantillaId: t.plantilles[0] ?? null, fragment: t.fragment ?? null, article: t.base !== "—" ? t.base : null };
}
