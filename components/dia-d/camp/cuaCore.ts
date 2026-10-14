/**
 * Cua de sortida de l'app de camp — lògica PURA (sense IndexedDB ni xarxa).
 *
 * Tota mutació del camp passa primer per la cua: es desa al dispositiu, la UI s'actualitza de
 * manera optimista i un procés l'envia en sèrie quan hi ha connexió. El servidor és idempotent
 * per `clientId` (= `id` de l'element), de manera que reenviar mai duplica res.
 */

export type EstatSortida = "PENDENT" | "ENVIANT" | "ERROR" | "CONFLICTE" | "ENVIAT";

export type TipusSortida =
  | "checkin"
  | "checklist"
  | "participacio"
  | "incidencia"
  | "incidencia-detalls"
  | "incidencia-fotos"
  | "sollicitud"
  | "sollicitud-detalls"
  | "sollicitud-cancel"
  | "missatge"
  | "acta"
  | "acta-foto"
  | "recompte"
  | "avis-llegit"
  | "triatge"
  | "avis-coord";

export interface FitxerSortida {
  camp: string;
  blob: Blob;
  nom: string;
}

export interface ErrorSortida {
  missatge: string;
  code?: string;
  status?: number;
  /** Cos complet de l'error (p. ex. 409 JA_OBERTA amb l'id de la sol·licitud existent) */
  cos?: unknown;
}

export interface ElementSortida {
  /** = clientId enviat al servidor */
  id: string;
  tipus: TipusSortida;
  /** Text curt per a la UI: «Incidència · Falten paperetes» */
  etiqueta: string;
  metode: "POST" | "PUT" | "PATCH";
  /** Pot contenir «{id}», que es resol amb la resposta de `dependeixDe` */
  url: string;
  cos?: unknown;
  multipart?: { camps: [string, string][]; fitxers: FitxerSortida[] };
  /** Element que s'ha d'haver enviat abans (p. ex. les fotos d'una incidència encara no creada) */
  dependeixDe?: string;
  /** Clau de fusió: un element pendent amb la mateixa clau s'actualitza en lloc de duplicar-se */
  fusio?: string;
  /** Referències per a la UI (mesaId, kind…) */
  ref?: Record<string, string>;
  creatAt: number;
  actualitzatAt: number;
  intents: number;
  properIntentAt: number;
  estat: EstatSortida;
  error?: ErrorSortida;
  resposta?: unknown;
  enviatAt?: number;
  /** Bytes aproximats (per a la UI i per decidir l'ordre) */
  mida: number;
  /** Progrés de pujada 0-1 (només en memòria mentre s'envia) */
  progres?: number;
}

export type NouElement = Pick<ElementSortida, "id" | "tipus" | "etiqueta" | "metode" | "url"> &
  Partial<Pick<ElementSortida, "cos" | "multipart" | "dependeixDe" | "fusio" | "ref">>;

export const BACKOFF_BASE_MS = 5_000;
export const BACKOFF_MAX_MS = 5 * 60_000;
/** Els enviats es conserven unes hores per a l'historial i el mapeig clientId → id del servidor */
export const RETENCIO_ENVIATS_MS = 36 * 3600_000;

export function midaDe(e: Pick<ElementSortida, "cos" | "multipart">): number {
  let n = e.cos === undefined ? 0 : JSON.stringify(e.cos).length;
  if (e.multipart) {
    n += e.multipart.camps.reduce((a, [k, v]) => a + k.length + v.length, 0);
    n += e.multipart.fitxers.reduce((a, f) => a + (f.blob?.size ?? 0), 0);
  }
  return n;
}

export function creaElement(nou: NouElement, ara: number): ElementSortida {
  return { ...nou, creatAt: ara, actualitzatAt: ara, intents: 0, properIntentAt: ara, estat: "PENDENT", mida: midaDe(nou) };
}

/** Espera abans del proper intent: 5 s, 10 s, 20 s… fins a 5 min, amb una mica d'atzar perquè no hi vagin tots alhora. */
export function backoff(intents: number, atzar = 0.5): number {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.max(0, intents - 1));
  return Math.round(base * (0.85 + 0.3 * atzar));
}

export type ClasseError = "XARXA" | "REINTENTA" | "SESSIO" | "CONFLICTE" | "DEFINITIU";

/** Com tractar una resposta d'error del servidor (status 0 = sense xarxa). */
export function classificaError(status: number, code?: string | null): ClasseError {
  if (status === 0) return "XARXA";
  if (status === 401) return "SESSIO";
  if (status === 409 && (code === "JA_OBERTA" || code === "CONFLICTE")) return "CONFLICTE";
  // 409 TANCAT/TRANSICIO_INVALIDA i similars: l'acció ja no té sentit; cal que la persona decideixi
  if (status === 408 || status === 425 || status === 429 || status >= 500) return "REINTENTA";
  return "DEFINITIU";
}

/** Ordre d'enviament: per creació; els elements lleugers (sense fitxers) no esperen darrere de fotos grans. */
export function ordena(items: readonly ElementSortida[]): ElementSortida[] {
  return [...items].sort((a, b) => {
    const pa = a.multipart?.fitxers.length ? 1 : 0;
    const pb = b.multipart?.fitxers.length ? 1 : 0;
    if (pa !== pb) return pa - pb;
    return a.creatAt - b.creatAt;
  });
}

export type EstatDependencia = "LLIURE" | "ESPERA" | "TRENCADA";

export function estatDependencia(e: ElementSortida, items: readonly ElementSortida[]): EstatDependencia {
  if (!e.dependeixDe) return "LLIURE";
  const dep = items.find((x) => x.id === e.dependeixDe);
  if (!dep) return "TRENCADA";
  if (dep.estat === "ENVIAT") return "LLIURE";
  if (dep.estat === "ERROR" || dep.estat === "CONFLICTE") return "ESPERA";
  return "ESPERA";
}

/** Següent element a enviar ara mateix (o null). */
export function seguent(items: readonly ElementSortida[], ara: number): ElementSortida | null {
  for (const e of ordena(items)) {
    if (e.estat !== "PENDENT" || e.properIntentAt > ara) continue;
    if (estatDependencia(e, items) !== "LLIURE") continue;
    return e;
  }
  return null;
}

/** Quan caldrà tornar a mirar la cua (ms des d'ara) o null si no hi ha res programat. */
export function properDespertar(items: readonly ElementSortida[], ara: number): number | null {
  const ts = items.filter((e) => e.estat === "PENDENT").map((e) => e.properIntentAt);
  if (!ts.length) return null;
  return Math.max(0, Math.min(...ts) - ara);
}

/** Id del recurs creat al servidor a partir de la resposta d'un element enviat. */
export function idServidor(e: Pick<ElementSortida, "tipus" | "resposta">): string | null {
  const r = e.resposta as Record<string, unknown> | undefined;
  if (!r) return null;
  if (e.tipus === "acta" || e.tipus === "acta-foto") return typeof r.actaId === "string" ? r.actaId : null;
  const el = r.element as Record<string, unknown> | undefined;
  if (el && typeof el.id === "string") return el.id;
  return typeof r.id === "string" ? r.id : null;
}

/** URL definitiva (substitueix «{id}» per l'id del servidor de la dependència). */
export function resolUrl(e: ElementSortida, items: readonly ElementSortida[]): string | null {
  if (!e.url.includes("{id}")) return e.url;
  const dep = items.find((x) => x.id === e.dependeixDe);
  const id = dep ? idServidor(dep) : null;
  return id ? e.url.replace("{id}", encodeURIComponent(id)) : null;
}

interface CosChecklist {
  mesaId: string;
  respostes: { itemId: string }[];
  fita?: unknown;
}

/** Fusiona un element nou amb un de pendent amb la mateixa clau de fusió. */
export function fusiona(existent: ElementSortida, nou: NouElement, ara: number): ElementSortida {
  let cos = nou.cos;
  if (existent.tipus === "checklist" && nou.tipus === "checklist") {
    const a = existent.cos as CosChecklist;
    const b = nou.cos as CosChecklist;
    const per = new Map(a.respostes.map((r) => [r.itemId, r]));
    for (const r of b.respostes) per.set(r.itemId, r);
    cos = { ...a, ...b, respostes: Array.from(per.values()), ...(b.fita ? { fita: b.fita } : a.fita ? { fita: a.fita } : {}) };
  } else if (existent.tipus === "incidencia-detalls" || existent.tipus === "sollicitud-detalls") {
    cos = { ...(existent.cos as object), ...(nou.cos as object) };
  }
  const fusionat: ElementSortida = { ...existent, etiqueta: nou.etiqueta, cos, actualitzatAt: ara, properIntentAt: ara, estat: "PENDENT", error: undefined };
  return { ...fusionat, mida: midaDe(fusionat) };
}

/** Element pendent (no en vol) amb el qual es pot fusionar un de nou. */
export function candidatFusio(items: readonly ElementSortida[], nou: NouElement): ElementSortida | null {
  if (!nou.fusio) return null;
  return items.find((e) => e.fusio === nou.fusio && (e.estat === "PENDENT" || e.estat === "ERROR")) ?? null;
}

export interface ResumCua {
  total: number;
  pendents: number;
  enviant: number;
  errors: number;
  conflictes: number;
  enviats: number;
  /** Bytes per enviar */
  midaPendent: number;
  /** Elements que necessiten una decisió de la persona */
  requereixenAccio: number;
}

export function resum(items: readonly ElementSortida[]): ResumCua {
  const r: ResumCua = { total: items.length, pendents: 0, enviant: 0, errors: 0, conflictes: 0, enviats: 0, midaPendent: 0, requereixenAccio: 0 };
  for (const e of items) {
    if (e.estat === "PENDENT") r.pendents++;
    else if (e.estat === "ENVIANT") r.enviant++;
    else if (e.estat === "ERROR") r.errors++;
    else if (e.estat === "CONFLICTE") r.conflictes++;
    else r.enviats++;
    if (e.estat !== "ENVIAT") r.midaPendent += e.mida;
  }
  r.requereixenAccio = r.errors + r.conflictes;
  return r;
}

/** Elimina els enviats antics (es conserven les darreres hores per a l'historial). */
export function caducats(items: readonly ElementSortida[], ara: number): string[] {
  return items.filter((e) => e.estat === "ENVIAT" && ara - (e.enviatAt ?? e.actualitzatAt) > RETENCIO_ENVIATS_MS).map((e) => e.id);
}

/** Aplica el resultat d'un intent d'enviament. */
export function despresDeIntent(e: ElementSortida, r: { status: number; cos: unknown }, ara: number, atzar = 0.5): ElementSortida {
  const base = { ...e, progres: undefined, actualitzatAt: ara };
  if (r.status >= 200 && r.status < 300) {
    // Les fotos d'una sortida ja enviada no cal tornar-les a guardar: s'alliberen
    const multipart = e.multipart ? { camps: e.multipart.camps, fitxers: [] } : undefined;
    return { ...base, estat: "ENVIAT", resposta: r.cos, enviatAt: ara, error: undefined, multipart, mida: e.multipart ? 0 : e.mida };
  }
  const cos = (r.cos ?? {}) as { error?: string; code?: string };
  const classe = classificaError(r.status, cos.code);
  const intents = e.intents + 1;
  const missatge = r.status === 0 ? "Sense connexió" : cos.error || `Error ${r.status}`;
  const error: ErrorSortida = { missatge, code: cos.code ?? (r.status === 0 ? "XARXA" : undefined), status: r.status, cos: r.cos };
  switch (classe) {
    case "XARXA":
    case "REINTENTA":
    case "SESSIO":
      return { ...base, estat: "PENDENT", intents, properIntentAt: ara + backoff(intents, atzar), error };
    case "CONFLICTE":
      return { ...base, estat: "CONFLICTE", intents, error };
    default:
      return { ...base, estat: "ERROR", intents, error };
  }
}
