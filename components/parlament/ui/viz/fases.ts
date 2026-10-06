/**
 * Fases de tramitació d'una iniciativa a partir dels seus tràmits (part pura).
 *
 * Els tràmits de parlament.cat són text lliure («Admissió a tràmit de la
 * iniciativa», «Obertura termini presentació esmenes…», «Aprovació en el
 * Ple»...). Aquí es classifiquen en fases canòniques i es calcula, per a la
 * tipologia de l'expedient, quines fases s'han fet, quina és l'actual i si
 * hi ha un termini obert. Testejat a __tests__/parlament-viz-fases.test.ts.
 */

import { tipologia, type TipologiaKey } from "./tokens";
import { toDate } from "./format";

export type FaseKey = "REGISTRE" | "ADMISSIO" | "PUBLICACIO" | "ESMENES" | "RESPOSTA" | "COMISSIO" | "PLE" | "RESOLUCIO";
export type FaseEstat = "fet" | "actual" | "pendent" | "omes" | "fallit";
export type ResultatTramitacio = "APROVADA" | "REBUTJADA" | "RETIRADA" | "DECAIGUDA" | "RESPOSTA" | "SUBSTANCIADA";

export interface TramitInput {
  /** Data del tràmit (ISO o "dd/mm/aaaa") */
  data: string;
  descripcio: string;
  organ?: string | null;
  sessio?: string | number | null;
  /** «BOPC 166 T», «DSPC-P 049»... */
  publicacio?: string | null;
  /** Observacions (p. ex. «15 dies hàbils (del 21.10.2024 al 11.11.2024)») */
  observacions?: string | null;
  terminiInici?: string | null;
  terminiFi?: string | null;
  href?: string | null;
}

export interface FaseView {
  key: FaseKey;
  label: string;
  estat: FaseEstat;
  /** Data del darrer tràmit de la fase */
  data: string | null;
  /** Descripció del darrer tràmit de la fase */
  detall: string | null;
  /** Publicacions dels tràmits de la fase */
  refs: string[];
  /** Termini associat (obert o el darrer) */
  termini: { inici: string | null; fi: string } | null;
  tramits: number;
}

export interface TramitacioDerivada {
  fases: FaseView[];
  /** Índex de la fase actual (o de la final si està tancada) */
  actual: number;
  resultat: ResultatTramitacio | null;
  tramits: Array<TramitInput & { fase: FaseKey | null; iso: string }>;
}

const FASES_PER_TIPOLOGIA: Partial<Record<TipologiaKey, FaseKey[]>> & { DEFAULT: FaseKey[] } = {
  PL: ["REGISTRE", "ADMISSIO", "PUBLICACIO", "ESMENES", "COMISSIO", "PLE", "RESOLUCIO"],
  PPL: ["REGISTRE", "ADMISSIO", "PUBLICACIO", "ESMENES", "COMISSIO", "PLE", "RESOLUCIO"],
  DL: ["REGISTRE", "PUBLICACIO", "PLE", "RESOLUCIO"],
  PR: ["REGISTRE", "ADMISSIO", "PUBLICACIO", "ESMENES", "COMISSIO", "RESOLUCIO"],
  MOCIO: ["REGISTRE", "ADMISSIO", "PUBLICACIO", "ESMENES", "PLE", "RESOLUCIO"],
  INTERP: ["REGISTRE", "ADMISSIO", "PLE", "RESOLUCIO"],
  PREG_ORAL: ["REGISTRE", "ADMISSIO", "PLE", "RESOLUCIO"],
  PREG_PRES: ["REGISTRE", "ADMISSIO", "PLE", "RESOLUCIO"],
  PREG_ESCRITA: ["REGISTRE", "ADMISSIO", "PUBLICACIO", "RESPOSTA", "RESOLUCIO"],
  SOL_INFO: ["REGISTRE", "ADMISSIO", "PUBLICACIO", "RESPOSTA", "RESOLUCIO"],
  COMPAREIXENCA: ["REGISTRE", "ADMISSIO", "COMISSIO", "RESOLUCIO"],
  SESSIO_INFO: ["REGISTRE", "ADMISSIO", "COMISSIO", "RESOLUCIO"],
  DEFAULT: ["REGISTRE", "ADMISSIO", "PUBLICACIO", "RESOLUCIO"],
};

/** Fases instantànies: un cop fetes, la fase actual és la següent. */
const INSTANTANIES: ReadonlySet<FaseKey> = new Set<FaseKey>(["REGISTRE", "ADMISSIO", "PUBLICACIO"]);
/** Fases que es poden saltar (lectura única, tramitació directa en Ple...). */
const OPCIONALS: ReadonlySet<FaseKey> = new Set<FaseKey>(["ESMENES", "COMISSIO", "PUBLICACIO", "ADMISSIO"]);

function labelFase(k: FaseKey, t: TipologiaKey, resultat: ResultatTramitacio | null): string {
  switch (k) {
    case "REGISTRE": return "Registre";
    case "ADMISSIO": return "Admissió";
    case "PUBLICACIO": return "Publicació BOPC";
    case "ESMENES": return "Esmenes";
    case "RESPOSTA": return "Termini de resposta";
    case "COMISSIO": return t === "COMPAREIXENCA" || t === "SESSIO_INFO" ? "Comissió" : t === "PR" ? "Comissió" : "Ponència i comissió";
    case "PLE": return t === "INTERP" || t.startsWith("PREG") ? "Substanciació" : "Ple";
    case "RESOLUCIO":
      if (resultat === "REBUTJADA") return "Rebuig";
      if (resultat === "RETIRADA") return "Retirada";
      if (resultat === "DECAIGUDA") return "Decaiguda";
      if (t === "PREG_ESCRITA" || t === "SOL_INFO") return "Resposta";
      if (t === "INTERP" || t === "PREG_ORAL" || t === "PREG_PRES" || t === "COMPAREIXENCA" || t === "SESSIO_INFO") return "Tancament";
      if (t === "PR" || t === "MOCIO") return "Adopció";
      return "Aprovació";
  }
}

/** Classifica un tràmit en una fase (null si no encaixa). */
export function classificaTramit(descripcio: string): { fase: FaseKey | null; resultat: ResultatTramitacio | null } {
  const d = descripcio.toLowerCase();
  if (/retirada|retira/.test(d)) return { fase: "RESOLUCIO", resultat: "RETIRADA" };
  if (/decaigu|caducitat/.test(d)) return { fase: "RESOLUCIO", resultat: "DECAIGUDA" };
  if (/rebuig|rebutj|no pres(a|a) en consideraci/.test(d)) return { fase: "RESOLUCIO", resultat: "REBUTJADA" };
  if (/aprovaci[óo] (en el ple|en comissi|definitiva)|adopci[óo]|aprovaci[óo] de la (moci|resoluci|versi)|publicaci[óo] de la (llei|resoluci|moci)|dogc|\bboe\b/.test(d))
    return { fase: "RESOLUCIO", resultat: "APROVADA" };
  if (/(publicaci[óo]|admissi[óo]).*(resposta|contestaci)/.test(d)) return { fase: "RESOLUCIO", resultat: "RESPOSTA" };
  if (/resposta|contestaci/.test(d)) return { fase: "RESPOSTA", resultat: null };
  if (/substanciaci|tingu(da|t) la compareixen|sessi[óo] informativa tinguda/.test(d)) return { fase: "PLE", resultat: "SUBSTANCIADA" };
  if (/esmen|pr[òo]rroga/.test(d)) return { fase: "ESMENES", resultat: null };
  if (/ponènci|ponenci|dictamen|comissi[óo]|compareix/.test(d)) return { fase: "COMISSIO", resultat: null };
  if (/\bple\b|totalitat|lectura [úu]nica|ordre del dia/.test(d)) return { fase: "PLE", resultat: null };
  if (/admissi|qualificaci/.test(d)) return { fase: "ADMISSIO", resultat: null };
  if (/publicaci/.test(d)) return { fase: "PUBLICACIO", resultat: null };
  if (/presentaci|registre|entrada|coneixement/.test(d)) return { fase: "REGISTRE", resultat: null };
  return { fase: null, resultat: null };
}

/** "dd/mm/aaaa" o "dd.mm.aaaa" → "aaaa-mm-dd"; ISO es manté. */
export function normalitzaData(s: string): string {
  const m = s.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return s.trim();
}

/** «15 dies hàbils (del 21.10.2024 al 11.11.2024)» → { inici, fi, dies, habils }. */
export function parseTerminiObservacions(obs: string | null | undefined): { inici: string; fi: string; dies: number | null; habils: boolean } | null {
  const s = obs ?? "";
  const m = s.match(/del\s+(\d{1,2}[./]\d{1,2}[./]\d{4})\s+al\s+(\d{1,2}[./]\d{1,2}[./]\d{4})/i);
  if (!m) return null;
  const d = s.match(/(\d+)\s+dies\s+(h[àa]bils|naturals)?/i);
  return { inici: normalitzaData(m[1]), fi: normalitzaData(m[2]), dies: d ? Number(d[1]) : null, habils: !d || !/naturals/i.test(d[2] ?? "") };
}

/** Deriva les fases de tramitació d'un expedient. */
export function derivaFases(tramitsIn: TramitInput[], tipologiaValor: string | null | undefined, ara: Date = new Date()): TramitacioDerivada {
  const t = tipologia(tipologiaValor).key;
  const keys = FASES_PER_TIPOLOGIA[t] ?? FASES_PER_TIPOLOGIA.DEFAULT;

  const tramits = tramitsIn
    .map((tr) => {
      const iso = normalitzaData(tr.data);
      const c = classificaTramit(tr.descripcio);
      const obs = parseTerminiObservacions(tr.observacions);
      let fase = c.fase;
      // Si la fase no existeix per a aquesta tipologia, s'acosta a la més propera
      if (fase && !keys.includes(fase)) {
        if (fase === "PLE" && keys.includes("COMISSIO")) fase = "COMISSIO";
        else if (fase === "COMISSIO" && keys.includes("PLE")) fase = "PLE";
        else if (fase === "RESPOSTA") fase = "RESOLUCIO";
        else if (fase === "ESMENES" && keys.includes("RESPOSTA")) fase = "RESPOSTA";
        else fase = null;
      }
      return {
        ...tr,
        iso,
        terminiInici: tr.terminiInici ?? obs?.inici ?? null,
        terminiFi: tr.terminiFi ?? obs?.fi ?? null,
        fase,
        _resultat: c.resultat,
      };
    })
    .sort((a, b) => toDate(a.iso).getTime() - toDate(b.iso).getTime());

  let resultat: ResultatTramitacio | null = null;
  for (const tr of tramits) if (tr._resultat && tr.fase === "RESOLUCIO") resultat = tr._resultat;
  if (!resultat) for (const tr of tramits) if (tr._resultat === "SUBSTANCIADA") resultat = "SUBSTANCIADA";

  let maxIdx = -1;
  for (const tr of tramits) if (tr.fase) maxIdx = Math.max(maxIdx, keys.indexOf(tr.fase));
  // Una interpel·lació/pregunta substanciada queda tancada
  if (resultat === "SUBSTANCIADA") maxIdx = keys.length - 1;
  const tancada = maxIdx === keys.length - 1 && resultat !== null;

  let actual = maxIdx;
  if (!tancada && maxIdx >= 0 && INSTANTANIES.has(keys[maxIdx]) && maxIdx < keys.length - 1) actual = maxIdx + 1;
  if (maxIdx < 0) actual = 0;

  const fases: FaseView[] = keys.map((k, i) => {
    const deFase = tramits.filter((tr) => tr.fase === k);
    const darrer = deFase[deFase.length - 1] ?? null;
    let ambTermini = [...deFase].reverse().find((tr) => tr.terminiFi && toDate(tr.terminiFi) >= startOfDay(ara)) ?? [...deFase].reverse().find((tr) => tr.terminiFi);
    // El termini sovint penja del tràmit de publicació («15 dies hàbils...»): la fase actual l'hereta
    if (!ambTermini && i === actual && !tancada) ambTermini = [...tramits].reverse().find((tr) => tr.terminiFi);
    let estat: FaseEstat;
    if (tancada && i === keys.length - 1) estat = resultat === "REBUTJADA" || resultat === "DECAIGUDA" || resultat === "RETIRADA" ? "fallit" : "fet";
    else if (i === actual && !tancada) estat = "actual";
    else if (i < actual || (tancada && i < keys.length - 1)) estat = deFase.length > 0 || !OPCIONALS.has(k) ? "fet" : "omes";
    else estat = "pendent";
    return {
      key: k,
      label: labelFase(k, t, k === "RESOLUCIO" ? resultat : null),
      estat,
      // La fase final pren la data de la decisió (aprovació, rebuig...), no la de la darrera publicació
      data: (k === "RESOLUCIO" ? tramitsResultat(deFase)?.iso : null) ?? darrer?.iso ?? null,
      detall: darrer?.descripcio ?? null,
      refs: Array.from(new Set(deFase.map((tr) => tr.publicacio).filter((p): p is string => !!p))),
      termini: ambTermini?.terminiFi ? { inici: ambTermini.terminiInici ?? null, fi: ambTermini.terminiFi } : null,
      tramits: deFase.length,
    };
  });

  return {
    fases,
    actual: tancada ? keys.length - 1 : actual,
    resultat,
    tramits: tramits.map(({ _resultat, ...tr }) => {
      void _resultat;
      return tr;
    }),
  };
}

function tramitsResultat<T extends { _resultat: ResultatTramitacio | null; descripcio: string }>(l: T[]): T | undefined {
  return l.find((x) => x._resultat && !/public|dogc|boe|versi/i.test(x.descripcio)) ?? l.find((x) => x._resultat);
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
