/**
 * Detector de faltes (ortografia, gramàtica i estil) per als editors ofimàtics.
 * Part PURA (sense dependències): la fan servir el servidor (/api/drive/ortografia),
 * els editors al navegador i els tests (__tests__/office-ortografia.test.ts).
 *
 * Motor principal: LanguageTool (autoallotjat, LANGUAGETOOL_URL), que és el
 * corrector de referència per al català (el manté Softcatalà) i també cobreix
 * castellà i anglès amb gramàtica. Si no està configurat o no respon, s'apliquen
 * les regles locals d'aquest fitxer (paraules repetides, espais, puntuació, ela
 * geminada, faltes freqüents…) i el corrector natiu del navegador.
 *
 * Idioma per defecte: SEMPRE català.
 */

export type IdiomaOrtografia = "ca" | "ca-valencia" | "es" | "en-US" | "en-GB";

export const IDIOMA_PER_DEFECTE: IdiomaOrtografia = "ca";

export const IDIOMES_ORTOGRAFIA: { value: IdiomaOrtografia; label: string; curt: string; lang: string }[] = [
  { value: "ca", label: "Català", curt: "CA", lang: "ca" },
  { value: "ca-valencia", label: "Català (valencià)", curt: "CA-VAL", lang: "ca" },
  { value: "es", label: "Castellà", curt: "ES", lang: "es" },
  { value: "en-US", label: "Anglès (EUA)", curt: "EN", lang: "en" },
  { value: "en-GB", label: "Anglès (Regne Unit)", curt: "EN-GB", lang: "en" },
];

export function esIdiomaOrtografia(v: unknown): v is IdiomaOrtografia {
  return typeof v === "string" && IDIOMES_ORTOGRAFIA.some((i) => i.value === v);
}

/** Codi d'idioma de LanguageTool. */
export function codiLanguageTool(idioma: IdiomaOrtografia): string {
  switch (idioma) {
    case "ca": return "ca-ES";
    case "ca-valencia": return "ca-ES-valencia";
    case "es": return "es";
    case "en-US": return "en-US";
    case "en-GB": return "en-GB";
  }
}

/** Atribut `lang` HTML (corrector natiu del navegador). */
export function langHtml(idioma: IdiomaOrtografia): string {
  return IDIOMES_ORTOGRAFIA.find((i) => i.value === idioma)?.lang ?? "ca";
}

export type TipusFalta = "ortografia" | "gramatica" | "estil" | "tipografia";

export interface FaltaOrtografia {
  /** Posició dins el text enviat (unitats UTF-16, com String.prototype.slice) */
  offset: number;
  length: number;
  /** Fragment marcat (text.slice(offset, offset + length)) */
  text: string;
  missatge: string;
  missatgeCurt?: string;
  suggeriments: string[];
  tipus: TipusFalta;
  regla: string;
  /** "languagetool" o "local" */
  font: "languagetool" | "local";
}

export interface ResultatOrtografia {
  faltes: FaltaOrtografia[];
  /** Motor que ha fet la revisió */
  motor: "languagetool" | "local";
  idioma: IdiomaOrtografia;
}

export const MAX_TEXT_ORTOGRAFIA = 40_000;

// ─── LanguageTool ────────────────────────────────────────────────────────────

interface LtMatch {
  message?: string;
  shortMessage?: string;
  offset?: number;
  length?: number;
  replacements?: { value?: string }[];
  rule?: { id?: string; issueType?: string; category?: { id?: string; name?: string } };
}

/** Classifica una regla de LanguageTool en un dels nostres tipus. */
export function tipusDeRegla(issueType: string | undefined, categoryId: string | undefined): TipusFalta {
  const cat = (categoryId ?? "").toUpperCase();
  const issue = (issueType ?? "").toLowerCase();
  if (issue === "misspelling" || cat === "TYPOS" || cat === "SPELLING") return "ortografia";
  if (issue === "typographical" || cat === "TYPOGRAPHY" || cat === "PUNCTUATION" || cat === "CASING") return "tipografia";
  if (issue === "style" || issue === "locale-violation" || issue === "register" || cat === "STYLE" || cat === "REDUNDANCY" || cat === "REGIONALISMS") return "estil";
  return "gramatica";
}

/** Normalitza la resposta JSON de LanguageTool /v2/check. */
export function normalitzaLanguageTool(text: string, data: unknown, maxSuggeriments = 6): FaltaOrtografia[] {
  const matches = (data as { matches?: LtMatch[] } | null)?.matches;
  if (!Array.isArray(matches)) return [];
  const out: FaltaOrtografia[] = [];
  for (const m of matches) {
    const offset = Number(m.offset);
    const length = Number(m.length);
    if (!Number.isFinite(offset) || !Number.isFinite(length) || offset < 0 || length <= 0 || offset + length > text.length) continue;
    out.push({
      offset,
      length,
      text: text.slice(offset, offset + length),
      missatge: String(m.message ?? "Possible error"),
      ...(m.shortMessage ? { missatgeCurt: String(m.shortMessage) } : {}),
      suggeriments: (m.replacements ?? [])
        .map((r) => (typeof r?.value === "string" ? r.value : ""))
        .filter((v) => v !== "")
        .slice(0, maxSuggeriments),
      tipus: tipusDeRegla(m.rule?.issueType, m.rule?.category?.id),
      regla: String(m.rule?.id ?? "LT"),
      font: "languagetool",
    });
  }
  return out;
}

// ─── Regles locals (reserva sense LanguageTool) ─────────────────────────────

/** Faltes molt freqüents i inequívoques → forma correcta. Claus en minúscules. */
const FALTES_FREQUENTS: Record<"ca" | "es" | "en", Record<string, string>> = {
  ca: {
    perque: "perquè", perquê: "perquè", tambe: "també", tambè: "també", tamé: "també", aixo: "això",
    desde: "des de", ademés: "a més", ademes: "a més", vale: "d'acord", bueno: "bé", pues: "doncs",
    entonces: "llavors", llavons: "llavors", "lo que": "el que", osigui: "o sigui", aviam: "a veure",
    ningu: "ningú", algu: "algú", despres: "després", pero: "però",
    pressupuest: "pressupost", presupost: "pressupost", ajuntamnet: "ajuntament", ajuntamet: "ajuntament",
    comisió: "comissió", comisio: "comissió", sesió: "sessió", sessio: "sessió",
    regidoría: "regidoria", alcaldía: "alcaldia", policía: "policia",
    "tenir que": "haver de", "té que": "ha de", "tinc que": "he de", "tenim que": "hem de", "tenen que": "han de",
    "en base a": "d'acord amb", "a traves": "a través", atraves: "a través", "en quant a": "quant a",
    qüestio: "qüestió", questió: "qüestió", lingüistic: "lingüístic", ciutada: "ciutadà",
    economic: "econòmic", politica: "política", politic: "polític", "de acord": "d'acord",
  },
  es: {
    tambien: "también", tambièn: "también", despues: "después", asi: "así", ademas: "además",
    ayuntamieto: "ayuntamiento", presupesto: "presupuesto", sesion: "sesión", comision: "comisión",
    politica: "política", economico: "económico", ningun: "ningún", algun: "algún",
    atravez: "a través", "a traves": "a través", haiga: "haya", nadien: "nadie", dijistes: "dijiste",
    "en base a": "con base en", "en relacion a": "en relación con",
  },
  en: {
    teh: "the", recieve: "receive", seperate: "separate", definately: "definitely", occured: "occurred",
    untill: "until", wich: "which", accomodate: "accommodate", goverment: "government", enviroment: "environment",
    beleive: "believe", publically: "publicly", alot: "a lot", truely: "truly", tommorow: "tomorrow",
    neccessary: "necessary", occassion: "occasion", begining: "beginning", calender: "calendar", wierd: "weird",
  },
};

function familia(idioma: IdiomaOrtografia): "ca" | "es" | "en" {
  return idioma.startsWith("ca") ? "ca" : idioma === "es" ? "es" : "en";
}

function escapaRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Lletres (amb diacrítics) per delimitar paraules sense \b (que no coneix accents). */
const LLETRA = "A-Za-zÀ-ÖØ-öø-ÿĀ-ſ·";

function conservaMajuscules(original: string, correccio: string): string {
  if (original === original.toUpperCase() && original !== original.toLowerCase()) return correccio.toUpperCase();
  if (original[0] && original[0] === original[0].toUpperCase() && original[0] !== original[0].toLowerCase()) {
    return correccio.charAt(0).toUpperCase() + correccio.slice(1);
  }
  return correccio;
}

/**
 * Regles locals: no substitueixen LanguageTool, però detecten els errors més
 * habituals quan el servei no hi és (o com a complement immediat mentre respon).
 */
export function regleslocals(text: string, idioma: IdiomaOrtografia = IDIOMA_PER_DEFECTE): FaltaOrtografia[] {
  const out: FaltaOrtografia[] = [];
  const push = (offset: number, length: number, missatge: string, suggeriments: string[], tipus: TipusFalta, regla: string) => {
    out.push({ offset, length, text: text.slice(offset, offset + length), missatge, suggeriments, tipus, regla, font: "local" });
  };
  const fam = familia(idioma);
  const msg = {
    repetida: { ca: "Paraula repetida", es: "Palabra repetida", en: "Repeated word" }[fam],
    espais: { ca: "Hi ha més d'un espai seguit", es: "Hay más de un espacio seguido", en: "Multiple consecutive spaces" }[fam],
    espaiAbans: { ca: "Sobra l'espai abans del signe de puntuació", es: "Sobra el espacio antes del signo de puntuación", en: "Unnecessary space before punctuation" }[fam],
    espaiDespres: { ca: "Falta un espai després del signe de puntuació", es: "Falta un espacio después del signo de puntuación", en: "Missing space after punctuation" }[fam],
    majuscula: { ca: "La frase hauria de començar en majúscula", es: "La frase debería empezar con mayúscula", en: "Sentence should start with a capital letter" }[fam],
    frequent: { ca: "Possible falta d'ortografia o barbarisme", es: "Posible falta de ortografía", en: "Possible spelling mistake" }[fam],
  };

  // Paraules repetides ("el el", "de de")
  const rep = new RegExp(`(?<![${LLETRA}])([${LLETRA}]+)(\\s+)\\1(?![${LLETRA}])`, "giu");
  for (const m of text.matchAll(rep)) {
    const w = m[1];
    // "nous nous", "que que" en contextos legítims són rars; "la la" (música) s'accepta igualment com a avís
    if (/^\d+$/.test(w)) continue;
    push(m.index!, m[0].length, `${msg.repetida}: «${w}»`, [w], "gramatica", "PARAULA_REPETIDA");
  }

  // Espais dobles (no al començament de línia: pot ser sagnat)
  for (const m of text.matchAll(/(?<=\S) {2,}(?=\S)/g)) push(m.index!, m[0].length, msg.espais, [" "], "tipografia", "ESPAIS_DOBLES");

  // Espai abans de , . ; : (en francès/català no s'hi posa; ? ! només en ca/es/en tampoc)
  for (const m of text.matchAll(/(?<=[^\s\d]) +([,.;:!?])(?!\.)/g)) {
    push(m.index!, m[0].length, msg.espaiAbans, [m[1]], "tipografia", "ESPAI_ABANS_PUNTUACIO");
  }

  // Falta espai després de , ; (excepte xifres "1,5" i URLs)
  for (const m of text.matchAll(new RegExp(`([${LLETRA}])([,;])([${LLETRA}])`, "gu"))) {
    push(m.index! + 1, 1, msg.espaiDespres, [`${m[2]} `], "tipografia", "ESPAI_DESPRES_PUNTUACIO");
  }

  // Majúscula a l'inici de frase (després de . ! ? + espai)
  for (const m of text.matchAll(/([.!?])\s+([a-zà-ÿ])/g)) {
    const before = text.slice(Math.max(0, m.index! - 4), m.index! + 1);
    // abreviatures habituals: "p. ex.", "etc.", "Sr.", "núm.", "pàg."
    if (/(?:(?:^|[\s(])[a-zà-ÿ]|\bex|etc|sr|sra|núm|pàg|art|vs|aprox|cf|dr|dra|tel|av)\.$/i.test(before)) continue;
    const pos = m.index! + m[0].length - 1;
    push(pos, 1, msg.majuscula, [m[2].toUpperCase()], "tipografia", "MAJUSCULA_INICI_FRASE");
  }

  if (fam === "ca") {
    // Ela geminada mal escrita: "l.l", "l-l", "l•l", "ŀl" → "l·l"
    for (const m of text.matchAll(/([A-Za-zÀ-ÿ])([lL])[.\-•∙⋅]([lL])([A-Za-zÀ-ÿ])/g)) {
      const start = m.index! + 1;
      push(start, 3, "La ela geminada s'escriu amb punt volat: l·l", [`${m[2]}·${m[3]}`], "ortografia", "ELA_GEMINADA");
    }
    // Apòstrof seguit d'espai: "l' home" → "l'home"
    for (const m of text.matchAll(/(?<![A-Za-zÀ-ÿ])([lLdDsSnNmMtT])(['’]) +([A-Za-zÀ-ÿ])/g)) {
      push(m.index!, m[0].length, "Després de l'apòstrof no hi va espai", [`${m[1]}${m[2]}${m[3]}`], "ortografia", "APOSTROF_ESPAI");
    }
    // Article sense apostrofar davant vocal: "la escola", "el home" (casos clars)
    for (const m of text.matchAll(/(?<![A-Za-zÀ-ÿ])(el|la|de)\s+(h?[aeoàèéòóAEOÀÈÉÒÓ][a-zà-ÿ]{2,})/g)) {
      const art = m[1], w = m[2];
      // Excepcions: "la una", "la ona"? (la + "o" sí apostrofa); "de" + vocal sempre s'apostrofa
      if (art.toLowerCase() === "la" && /^h?[iu]/i.test(w)) continue; // la idea, la universitat
      if (/^(uns?|unes|una|ahir|ara|aquí|això|allò|aquest|aquesta|aquells?|aquelles|abans|anys?|altres?|on|ells?|elles|els|encara|entre|en|o|ostres|ell)$/i.test(w) && art.toLowerCase() !== "de") continue;
      if (art.toLowerCase() === "de" && /^(un|una|uns|unes|ahir|ara|aquí|això|allò|aquest|aquesta|aquests|aquestes|aquell|aquella|aquells|aquelles|abans|altres|on|ell|ella|ells|elles|els|en|entre|encara|o|amunt|avall|alguns|algunes|algú|algun|alguna|acord)$/i.test(w)) {
        // "de acord" sí és falta ("d'acord"): es tracta a part
        if (w.toLowerCase() !== "acord") continue;
      }
      const sug = `${art[0] === art[0].toUpperCase() ? art[0].toUpperCase() : art[0].toLowerCase()}'${w}`;
      push(m.index!, m[0].length, "Davant de vocal o hac, l'article o la preposició s'apostrofen", [sug], "ortografia", "APOSTROFACIO");
    }
    // Interrogació o exclamació inicials (no s'usen en català)
    for (const m of text.matchAll(/[¿¡]/g)) {
      push(m.index!, 1, "En català no s'usen els signes d'interrogació i exclamació inicials", [""], "tipografia", "SIGNE_INICIAL");
    }
  }

  if (fam === "es") {
    // Pregunta sense signe inicial: "Cómo estás?" (heurística: frase acabada en ? sense ¿)
    for (const m of text.matchAll(/(^|[.!?]\s+)([^¿.!?\n]{2,80})\?/g)) {
      const start = m.index! + m[1].length;
      push(start, 1, "Falta el signo de interrogación de apertura (¿)", [`¿${text[start]}`], "tipografia", "SIGNO_APERTURA");
    }
  }

  // Faltes freqüents (paraules soltes o expressions)
  const llista = FALTES_FREQUENTS[fam];
  for (const [mal, be] of Object.entries(llista)) {
    const re = new RegExp(`(?<![${LLETRA}'’-])${escapaRegex(mal)}(?![${LLETRA}])`, "giu");
    for (const m of text.matchAll(re)) {
      push(m.index!, m[0].length, `${msg.frequent}. Forma recomanada: «${be}»`, [conservaMajuscules(m[0], be)], mal.includes(" ") ? "gramatica" : "ortografia", "FALTA_FREQUENT");
    }
  }

  return dedupFaltes(out);
}

/** Ordena i treu solapaments (es queda amb la primera, i prioritza LanguageTool). */
export function dedupFaltes(faltes: FaltaOrtografia[]): FaltaOrtografia[] {
  const sorted = [...faltes].sort((a, b) =>
    a.offset - b.offset || (a.font === b.font ? b.length - a.length : a.font === "languagetool" ? -1 : 1)
  );
  const out: FaltaOrtografia[] = [];
  let end = -1;
  for (const f of sorted) {
    if (f.offset < end) continue;
    out.push(f);
    end = f.offset + f.length;
  }
  return out;
}

/** Combina resultats de LanguageTool amb els locals (LanguageTool mana en cas de solapament). */
export function combinaFaltes(lt: FaltaOrtografia[], locals: FaltaOrtografia[]): FaltaOrtografia[] {
  // De les locals només es mantenen les que LT no cobreix (p.ex. barbarismes que LT accepta en mode no exigent)
  const ocupat = (f: FaltaOrtografia) => lt.some((l) => f.offset < l.offset + l.length && l.offset < f.offset + f.length);
  return dedupFaltes([...lt, ...locals.filter((f) => !ocupat(f))]);
}

// ─── Agrupació de blocs (un sol request per a molts paràgrafs) ──────────────

export const SEPARADOR_BLOCS = "\n\n";

export interface BlocText { id: string; text: string }

/** Uneix blocs en un sol text i en retorna les posicions d'inici. */
export function uneixBlocs(blocs: BlocText[]): { text: string; inicis: number[] } {
  const inicis: number[] = [];
  let text = "";
  blocs.forEach((b, i) => {
    if (i > 0) text += SEPARADOR_BLOCS;
    inicis.push(text.length);
    text += b.text;
  });
  return { text, inicis };
}

/** Reparteix les faltes del text unit entre els blocs originals (offsets relatius a cada bloc). */
export function repartirFaltes(blocs: BlocText[], inicis: number[], faltes: FaltaOrtografia[]): Map<string, FaltaOrtografia[]> {
  const out = new Map<string, FaltaOrtografia[]>();
  blocs.forEach((b) => out.set(b.id, []));
  for (const f of faltes) {
    // Cerca binària del bloc que conté l'offset
    let lo = 0, hi = inicis.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (inicis[mid] <= f.offset) lo = mid; else hi = mid - 1;
    }
    const b = blocs[lo];
    if (!b) continue;
    const rel = f.offset - inicis[lo];
    if (rel < 0 || rel + f.length > b.text.length) continue; // creua el separador
    out.get(b.id)!.push({ ...f, offset: rel });
  }
  return out;
}

/** Parteix una llista de blocs en lots que no superin `max` caràcters. */
export function lotsDeBlocs(blocs: BlocText[], max = MAX_TEXT_ORTOGRAFIA): BlocText[][] {
  const lots: BlocText[][] = [];
  let actual: BlocText[] = [];
  let mida = 0;
  for (const b of blocs) {
    const t = b.text.length > max ? { ...b, text: b.text.slice(0, max) } : b;
    const extra = t.text.length + (actual.length ? SEPARADOR_BLOCS.length : 0);
    if (actual.length && mida + extra > max) { lots.push(actual); actual = []; mida = 0; }
    actual.push(t);
    mida += t.text.length + (actual.length > 1 ? SEPARADOR_BLOCS.length : 0);
  }
  if (actual.length) lots.push(actual);
  return lots;
}

/** Clau normalitzada per al diccionari personal (sense distingir majúscules). */
export function clauDiccionari(paraula: string): string {
  return paraula.trim().toLocaleLowerCase("ca");
}

/** Text de la falta en forma de paraula (per «Afegir al diccionari» / «Ignorar-ho tot»). */
export function esParaulaSola(text: string): boolean {
  return new RegExp(`^[${LLETRA}'’-]+$`, "u").test(text.trim());
}

export const ETIQUETA_TIPUS: Record<TipusFalta, string> = {
  ortografia: "Ortografia",
  gramatica: "Gramàtica",
  estil: "Estil",
  tipografia: "Tipografia",
};
