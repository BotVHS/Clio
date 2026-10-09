/**
 * Preparador de mocions — prompts, esquemes i normalitzadors dels resultats de
 * la IA (part pura, sense BD). Els fan servir la IA de l'app
 * (lib/municipi-mocions-server.ts) i l'MCP (desar_redaccio_mocio,
 * desar_analisi_mocio), de manera que tant si escriu el model de l'espai com
 * un assistent extern, el que es desa té sempre la mateixa forma.
 */

import type {
  AnalisiMocio,
  ArgumentariMocio,
  ComunicacioMocio,
  EsmenesPrevistesMocio,
  Nivell,
  OperacioIA,
} from "./municipi-mocions-api";

// ─── Marc comú ────────────────────────────────────────────────────────────────

const MARC = `Ets l'assessor jurídic i polític del grup municipal d'ALIANÇA CATALANA en un ajuntament de Catalunya. Treballes per als NOSTRES regidors (grups i regidors amb propi=true al dossier).

MARC NORMATIU que has de respectar (cita'l quan escaigui, sense inventar articles):
- Llei 7/1985, reguladora de les bases del règim local (LRBRL): art. 25 (competències municipals pròpies), art. 7 i 27 (delegades), art. 46.2.e (part de control dels plens ordinaris), art. 47 (majories).
- Decret legislatiu 2/2003, Text refós de la Llei municipal i de règim local de Catalunya (TRLMRLC): competències municipals i funcionament del Ple.
- RD 2568/1986, ROF: art. 97.3 (moció), 97.5 (esmena), art. 91.4 (mocions d'urgència: el Ple n'ha de votar primer la urgència; cal majoria absoluta per incloure un assumpte no previst a l'ordre del dia), art. 92 (retirada / sobre la taula).
- El Reglament orgànic municipal (ROM) preval sobre el ROF: respecta les notes del ROM del dossier (config.notesRom).
- Si l'acord comporta despesa o obligacions econòmiques: requereix informe d'intervenció (TRLRHL) i potser de secretaria; formula-ho com "instar el govern municipal a estudiar / incloure al pressupost..." en lloc d'ordenar una despesa.
- Quan la matèria NO és competència municipal, els acords han de ser "instar [l'administració competent: Generalitat, Govern de l'Estat, Parlament...]".
- Respecta els drets fonamentals i la Llei 19/2020 d'igualtat de tracte i no-discriminació: evita qualsevol redactat que es pugui impugnar per discriminatori; defensa les posicions del partit amb arguments de seguretat, convivència, identitat catalana, llengua, civisme, legalitat i bona gestió.
- Català normatiu i registre administratiu.

ESTIL D'UNA MOCIÓ:
- Títol curt i clar, en positiu ("per a...", "sobre...").
- Exposició de motius: 3-8 paràgrafs (context local, dades amb font, marc normatiu, antecedents al municipi, per què ara). Res d'insults ni adjectius gratuïts; contundent però impecable.
- Acords: entre 2 i 7, numerats pel sistema (NO hi posis "Primer.–"), cadascun començant amb un INFINITIU (instar, demanar, rebutjar, manifestar, encarregar, crear, impulsar...), concrets, verificables i, si cal, amb termini. L'exposició no es vota: el que compta són els acords.
- Trasllats: a qui s'enviaran els acords (Generalitat, Consell Comarcal, entitats, grups del Parlament...).
- Només fets que surtin del dossier o de coneixement general verificable. Si falta una dada, posa-la entre claudàtors: [DADA: ...].`;

const NOTA_FONTS = `Les FONTS són els ids del dossier (adjunts, textos i mocions de la Base de Coneixement, resultats de la cerca municipal, corpus del partit). Cita només ids que hi apareguin.`;

// ─── Redacció ─────────────────────────────────────────────────────────────────

export interface RedaccioMocio {
  titol: string;
  exposicioMotius: string;
  acords: string[];
  trasllats: string[];
  justificacioUrgencia: string | null;
  nota: string | null;
}

export const ESQUEMA_REDACCIO = `{"titol": string, "exposicioMotius": string (Markdown, paràgrafs separats per una línia en blanc), "acords": string[] (sense numeració), "trasllats": string[] (destinataris, p.ex. "el Departament d'Interior de la Generalitat"), "justificacioUrgencia": string|null (només mocions d'urgència), "nota": string (1-2 frases: què has fet i què cal revisar)}`;

export const SYSTEM_REDACTAR = `${MARC}

TASCA: redacta la MOCIÓ completa a partir de la idea (objectiu), les instruccions de l'equip i tot el context del dossier. Aprofita les mocions de l'arxiu com a referència (si una moció similar es va rebutjar, ajusta l'enfocament per fer-la més difícil de rebutjar; si és d'un altre municipi o una plantilla del partit, ADAPTA-LA al municipi). Si el dossier té un text vigent, millora'l mantenint-ne l'esperit.
${NOTA_FONTS}
Respon ÚNICAMENT amb JSON: ${ESQUEMA_REDACCIO}`;

export const SYSTEM_MILLORAR = `${MARC}

TASCA: reescriu el text VIGENT de la moció seguint les INSTRUCCIONS de l'equip (to, extensió, dades, enfocament, acords). Conserva el que funciona; no canviïs el sentit polític si no t'ho demanen.
Respon ÚNICAMENT amb JSON: ${ESQUEMA_REDACCIO}`;

// ─── Anàlisi ──────────────────────────────────────────────────────────────────

export const ESQUEMA_ANALISI = `{"resum": string, "probabilitatAprovacio": number 0-100, "competencia": {"tipus": "PROPIA"|"DELEGADA"|"IMPROPIA"|"ALIENA", "explicacio": string, "normativa": string[]}, "viabilitatJuridica": {"nivell": "ALT"|"MITJA"|"BAIX", "explicacio": string, "riscImpugnacio": string|null}, "impacteEconomic": {"teImpacte": boolean, "estimacio": string|null, "requereixInformeIntervencio": boolean, "explicacio": string}, "informesPreceptius": string[], "coherencia": {"ambPartit": string, "ambProgramaElectoral": string|null, "contradiccions": string[]}, "previsioVots": [{"grup": string, "grupId": string|null, "sentit": "FAVOR"|"CONTRA"|"ABSTENCIO"|"INCERT", "confianca": "ALT"|"MITJA"|"BAIX", "motiu": string}], "aliats": string[], "riscos": [{"risc": string, "nivell": "ALT"|"MITJA"|"BAIX", "mitigacio": string}], "millores": string[], "checklist": [{"tasca": string, "feta": false}], "fonts": string[]}`;

export const SYSTEM_ANALITZAR = `${MARC}

TASCA: ANALITZA la moció (text vigent) abans de presentar-la:
- Competència municipal (pròpia, delegada, impròpia o aliena) i normativa aplicable.
- Viabilitat jurídica i risc d'impugnació (Delegació del Govern, TSJC...).
- Impacte econòmic i informes preceptius (secretaria, intervenció).
- Coherència amb el posicionament del partit (corpus) i amb les nostres mocions anteriors de l'arxiu.
- PREVISIÓ DE VOT de CADA grup del dossier (fes servir l'històric de votacions de l'arxiu de mocions, els compromisos, les intervencions i si governen), amb confiança i motiu; aliats possibles.
- Riscos polítics i com mitigar-los; millores concretes del text.
- Checklist operatiu: registre abans de la data límit (dataLimit), signatures, Junta de Portaveus, informes, comunicació, convidar entitats afectades, preparar la intervenció...
${NOTA_FONTS}
Respon ÚNICAMENT amb JSON: ${ESQUEMA_ANALISI}`;

// ─── Argumentari ──────────────────────────────────────────────────────────────

export const ESQUEMA_ARGUMENTARI = `{"missatgeClau": string (una frase), "arguments": [{"titol": string, "text": string, "dada": string|null, "font": string|null (id del dossier)}], "intervencio": {"minuts": number, "text": string (per llegir en veu alta; ~130 paraules per minut)}, "repliques": [{"grup": string, "argumentPrevist": string, "resposta": string}], "preguntesDificils": [{"pregunta": string, "resposta": string}], "frasesCurtes": string[] (3-6 frases per a titulars o rèpliques breus)}`;

export const SYSTEM_ARGUMENTARI = `${MARC}

TASCA: prepara el DEBAT de la moció al ple per al nostre regidor/a ponent: missatge clau, 4-7 arguments amb dades, la INTERVENCIÓ ORAL de defensa ajustada als minuts indicats (≈130 paraules/minut, amb una obertura potent i un tancament que demani el vot), RÈPLIQUES previstes a cada grup (fes servir les seves posicions a l'arxiu de mocions i als plens), preguntes difícils amb resposta i frases curtes.
${NOTA_FONTS}
Respon ÚNICAMENT amb JSON: ${ESQUEMA_ARGUMENTARI}`;

// ─── Comunicació ──────────────────────────────────────────────────────────────

export const ESQUEMA_COMUNICACIO = `{"notaPremsa": {"titular": string, "subtitol": string, "cos": string (4-6 paràgrafs, amb una cita del nostre regidor/a)}, "xarxes": [{"canal": "X"|"INSTAGRAM"|"FACEBOOK"|"WHATSAPP"|"TELEGRAM", "text": string}], "eslogan": string|null}`;

export const SYSTEM_COMUNICACIO = `${MARC}

TASCA: prepara la COMUNICACIÓ de la moció: nota de premsa (titular, subtítol, cos amb cita del nostre regidor/a; si ja hi ha resultat de la votació, comunica'l i assenyala qui ha votat en contra), un post per a X (màxim 280 caràcters), Instagram, Facebook, un missatge de WhatsApp per a militants/simpatitzants i un de Telegram, i un eslògan curt.
Respon ÚNICAMENT amb JSON: ${ESQUEMA_COMUNICACIO}`;

// ─── Esmenes ──────────────────────────────────────────────────────────────────

export const ESQUEMA_ESMENES = `{"esmenes": [{"grup": string, "tipus": "TOTALITAT"|"MODIFICACIO"|"ADDICIO"|"SUPRESSIO", "punt": number|null (acord afectat, 1-based), "textPrevist": string, "probabilitat": "ALT"|"MITJA"|"BAIX", "resposta": "ACCEPTAR"|"TRANSACCIONAR"|"REBUTJAR", "textTransaccional": string|null, "motiu": string}], "liniesVermelles": string[]}`;

export const SYSTEM_ESMENES = `${MARC}

TASCA: anticipa les ESMENES que és probable que presentin els altres grups (fes servir el seu historial a l'arxiu de mocions, si governen i la seva ideologia) i recomana com respondre: acceptar, transaccionar (proposa el text transaccional) o rebutjar. Indica les nostres línies vermelles.
Respon ÚNICAMENT amb JSON: ${ESQUEMA_ESMENES}`;

export const SYSTEM_PER_OPERACIO: Record<OperacioIA, string> = {
  REDACTAR: SYSTEM_REDACTAR,
  MILLORAR: SYSTEM_MILLORAR,
  ANALITZAR: SYSTEM_ANALITZAR,
  ARGUMENTARI: SYSTEM_ARGUMENTARI,
  COMUNICACIO: SYSTEM_COMUNICACIO,
  ESMENES: SYSTEM_ESMENES,
};

export const MAX_TOKENS_PER_OPERACIO: Record<OperacioIA, number> = {
  REDACTAR: 6_000,
  MILLORAR: 6_000,
  ANALITZAR: 6_000,
  ARGUMENTARI: 7_000,
  COMUNICACIO: 4_000,
  ESMENES: 4_000,
};

// ─── Normalitzadors ───────────────────────────────────────────────────────────

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max = 20_000): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const strNull = (v: unknown, max = 20_000): string | null => str(v, max) || null;
const llista = (v: unknown, max = 40, llarg = 6_000): string[] =>
  (Array.isArray(v) ? v : []).map((x) => str(x, llarg)).filter(Boolean).slice(0, max);
const nivell = (v: unknown): Nivell => (v === "ALT" || v === "MITJA" || v === "BAIX" ? v : "MITJA");
const enum_ = <T extends string>(v: unknown, vals: readonly T[], def: T): T => ((vals as readonly string[]).includes(String(v)) ? (v as T) : def);
const objs = (v: unknown, max = 40): Obj[] => (Array.isArray(v) ? v.filter(esObj).slice(0, max) : []);

/** Treu numeracions que el model hagi posat ("Primer.–", "1.", "a)"). */
export function netejaAcord(a: string): string {
  return a
    .replace(/^\s*(\*\*)?\s*(primer|segon|tercer|quart|cinqu[eè]|sis[eè]|set[eè]|vuit[eè]|nov[eè]|des[eè]|onz[eè]|dotz[eè]|\d{1,2}|[a-z])\s*[.)\-–:]+\s*[-–]?\s*(\*\*)?\s*/i, "")
    .trim();
}

export function normalitzarRedaccio(raw: unknown): { redaccio: RedaccioMocio | null; errors: string[] } {
  const errors: string[] = [];
  if (!esObj(raw)) return { redaccio: null, errors: ["La resposta no és un objecte JSON"] };
  const titol = str(raw.titol, 400);
  const exposicioMotius = str(raw.exposicioMotius, 60_000);
  const acords = llista(raw.acords, 30).map(netejaAcord).filter(Boolean);
  if (!titol) errors.push("Falta 'titol'");
  if (!exposicioMotius) errors.push("Falta 'exposicioMotius'");
  if (!acords.length) errors.push("Falta 'acords' (llista no buida)");
  if (errors.length) return { redaccio: null, errors };
  return {
    redaccio: {
      titol,
      exposicioMotius,
      acords,
      trasllats: llista(raw.trasllats, 20, 400),
      justificacioUrgencia: strNull(raw.justificacioUrgencia, 8_000),
      nota: strNull(raw.nota, 2_000),
    },
    errors,
  };
}

export function normalitzarAnalisi(raw: unknown): { valor: AnalisiMocio | null; errors: string[] } {
  if (!esObj(raw)) return { valor: null, errors: ["La resposta no és un objecte JSON"] };
  const errors: string[] = [];
  const comp = esObj(raw.competencia) ? raw.competencia : {};
  const via = esObj(raw.viabilitatJuridica) ? raw.viabilitatJuridica : {};
  const eco = esObj(raw.impacteEconomic) ? raw.impacteEconomic : {};
  const coh = esObj(raw.coherencia) ? raw.coherencia : {};
  const resum = str(raw.resum, 4_000);
  if (!resum) errors.push("Falta 'resum'");
  const prob = typeof raw.probabilitatAprovacio === "number" && Number.isFinite(raw.probabilitatAprovacio) ? Math.max(0, Math.min(100, Math.round(raw.probabilitatAprovacio))) : null;
  if (errors.length) return { valor: null, errors };
  return {
    valor: {
      resum,
      probabilitatAprovacio: prob,
      competencia: { tipus: enum_(comp.tipus, ["PROPIA", "DELEGADA", "IMPROPIA", "ALIENA"] as const, "PROPIA"), explicacio: str(comp.explicacio, 4_000), normativa: llista(comp.normativa, 15, 400) },
      viabilitatJuridica: { nivell: nivell(via.nivell), explicacio: str(via.explicacio, 4_000), riscImpugnacio: strNull(via.riscImpugnacio, 2_000) },
      impacteEconomic: {
        teImpacte: eco.teImpacte === true,
        estimacio: strNull(eco.estimacio, 1_000),
        requereixInformeIntervencio: eco.requereixInformeIntervencio === true,
        explicacio: str(eco.explicacio, 3_000),
      },
      informesPreceptius: llista(raw.informesPreceptius, 10, 600),
      coherencia: { ambPartit: str(coh.ambPartit, 3_000), ambProgramaElectoral: strNull(coh.ambProgramaElectoral, 3_000), contradiccions: llista(coh.contradiccions, 15, 1_000) },
      previsioVots: objs(raw.previsioVots, 30)
        .map((v) => ({
          grup: str(v.grup, 120),
          grupId: strNull(v.grupId, 64),
          sentit: enum_(v.sentit, ["FAVOR", "CONTRA", "ABSTENCIO", "INCERT"] as const, "INCERT"),
          confianca: nivell(v.confianca),
          motiu: str(v.motiu, 1_500),
        }))
        .filter((v) => v.grup),
      aliats: llista(raw.aliats, 15, 200),
      riscos: objs(raw.riscos, 20).map((r) => ({ risc: str(r.risc, 1_000), nivell: nivell(r.nivell), mitigacio: str(r.mitigacio, 1_500) })).filter((r) => r.risc),
      millores: llista(raw.millores, 20, 1_500),
      checklist: objs(raw.checklist, 30).map((c) => ({ tasca: str(c.tasca, 400), feta: c.feta === true })).filter((c) => c.tasca),
      fonts: llista(raw.fonts, 60, 64),
    },
    errors,
  };
}

export function normalitzarArgumentari(raw: unknown, minutsDefecte: number): { valor: ArgumentariMocio | null; errors: string[] } {
  if (!esObj(raw)) return { valor: null, errors: ["La resposta no és un objecte JSON"] };
  const interv = esObj(raw.intervencio) ? raw.intervencio : {};
  const missatgeClau = str(raw.missatgeClau, 1_000);
  const text = str(interv.text, 30_000);
  const errors: string[] = [];
  if (!missatgeClau) errors.push("Falta 'missatgeClau'");
  if (!text) errors.push("Falta 'intervencio.text'");
  if (errors.length) return { valor: null, errors };
  return {
    valor: {
      missatgeClau,
      arguments: objs(raw.arguments, 15).map((a) => ({ titol: str(a.titol, 300), text: str(a.text, 4_000), dada: strNull(a.dada, 1_000), font: strNull(a.font, 64) })).filter((a) => a.titol || a.text),
      intervencio: { minuts: typeof interv.minuts === "number" && interv.minuts > 0 ? Math.min(60, Math.round(interv.minuts)) : minutsDefecte, text },
      repliques: objs(raw.repliques, 20).map((r) => ({ grup: str(r.grup, 120), argumentPrevist: str(r.argumentPrevist, 2_000), resposta: str(r.resposta, 3_000) })).filter((r) => r.resposta),
      preguntesDificils: objs(raw.preguntesDificils, 20).map((p) => ({ pregunta: str(p.pregunta, 1_000), resposta: str(p.resposta, 3_000) })).filter((p) => p.pregunta),
      frasesCurtes: llista(raw.frasesCurtes, 10, 400),
    },
    errors,
  };
}

const CANALS = ["X", "INSTAGRAM", "FACEBOOK", "WHATSAPP", "TELEGRAM"] as const;

export function normalitzarComunicacio(raw: unknown): { valor: ComunicacioMocio | null; errors: string[] } {
  if (!esObj(raw)) return { valor: null, errors: ["La resposta no és un objecte JSON"] };
  const np = esObj(raw.notaPremsa) ? raw.notaPremsa : {};
  const titular = str(np.titular, 400);
  const cos = str(np.cos, 20_000);
  if (!titular || !cos) return { valor: null, errors: ["Falta 'notaPremsa.titular' o 'notaPremsa.cos'"] };
  return {
    valor: {
      notaPremsa: { titular, subtitol: str(np.subtitol, 600), cos },
      xarxes: objs(raw.xarxes, 10).map((x) => ({ canal: enum_(x.canal, CANALS, "X"), text: str(x.text, 3_000) })).filter((x) => x.text),
      eslogan: strNull(raw.eslogan, 200),
    },
    errors: [],
  };
}

export function normalitzarEsmenesPrevistes(raw: unknown): { valor: EsmenesPrevistesMocio | null; errors: string[] } {
  if (!esObj(raw)) return { valor: null, errors: ["La resposta no és un objecte JSON"] };
  return {
    valor: {
      esmenes: objs(raw.esmenes, 30)
        .map((e) => ({
          grup: str(e.grup, 120),
          tipus: enum_(e.tipus, ["TOTALITAT", "MODIFICACIO", "ADDICIO", "SUPRESSIO"] as const, "MODIFICACIO"),
          punt: typeof e.punt === "number" && e.punt > 0 ? Math.round(e.punt) : null,
          textPrevist: str(e.textPrevist, 4_000),
          probabilitat: nivell(e.probabilitat),
          resposta: enum_(e.resposta, ["ACCEPTAR", "TRANSACCIONAR", "REBUTJAR"] as const, "REBUTJAR"),
          textTransaccional: strNull(e.textTransaccional, 4_000),
          motiu: str(e.motiu, 2_000),
        }))
        .filter((e) => e.textPrevist),
      liniesVermelles: llista(raw.liniesVermelles, 15, 600),
    },
    errors: [],
  };
}

/** Guia per a assistents externs via MCP (obtenir_mocio). */
export const GUIA_MOCIONS_MCP = {
  proposit:
    "Preparador de mocions del grup municipal d'Aliança Catalana. Redacta, analitza i prepara el debat i la comunicació de mocions PRÒPIES a partir del dossier (idea, instruccions, adjunts, Base de Coneixement del municipi, mocions similars de l'arxiu, cerca municipal i corpus del partit).",
  flux: [
    "1. `crear_mocio` (o `llistar_mocions`) i `actualitzar_mocio` per fixar idea (objectiu), instruccions, tipus, data del ple...",
    "2. Context: `adjuntar_context_mocio` (textos), `vincular_context_mocio` (textos i mocions de la Base de Coneixement; cerca'ls amb `cerca_coneixement_municipi`).",
    "3. `obtenir_mocio` amb ambDossier=true: llegeix el dossier i redacta.",
    "4. `desar_redaccio_mocio` desa una VERSIÓ nova (títol, exposició de motius, acords, trasllats). També pots fer que la IA de l'espai ho faci amb `generar_mocio_ia`.",
    "5. `desar_analisi_mocio` amb tipus ANALISI / ARGUMENTARI / COMUNICACIO / ESMENES segons els esquemes.",
    "6. Quan es presenti i es debati: `actualitzar_mocio` (estat, numeroRegistre, resultat, votacio...) i `arxivar_mocio` per passar-la a l'arxiu de la Base de Coneixement.",
  ],
  marc: MARC,
  esquemes: {
    REDACCIO: ESQUEMA_REDACCIO,
    ANALISI: ESQUEMA_ANALISI,
    ARGUMENTARI: ESQUEMA_ARGUMENTARI,
    COMUNICACIO: ESQUEMA_COMUNICACIO,
    ESMENES: ESQUEMA_ESMENES,
  },
};
