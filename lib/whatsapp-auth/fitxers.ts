/**
 * Lògica pura sobre els fitxers de l'estat d'autenticació de Baileys
 * (`useMultiFileAuthState`): reconeixement dels noms, normalització dels
 * identificadors de clau i classificació per a la neteja.
 *
 * Format dels noms (Baileys 7, Utils/use-multi-file-auth-state.js):
 *   - `creds.json`
 *   - `${tipus}-${id}.json`, on al nom s'hi ha aplicat `fixFileName`
 *     (`/` → `__`, `:` → `-`). La transformació no és reversible, per això
 *     l'emmagatzematge a la BD fa servir la mateixa forma normalitzada com a clau.
 *
 * Aquesta lògica té una còpia autònoma a scripts/whatsapp-neteja-fitxers.mjs
 * (s'executa al servidor sense el bundle de Next); els tests comproven que
 * totes dues classifiquen igual.
 */

/** Tipus de clau del SignalKeyStore de Baileys 7 (Types/Auth.d.ts, SignalDataTypeMap). */
export const TIPUS_CLAUS_BAILEYS = [
  "pre-key",
  "session",
  "sender-key",
  "sender-key-memory",
  "app-state-sync-key",
  "app-state-sync-version",
  "lid-mapping",
  "device-list",
  "tctoken",
  "identity-key",
] as const;

export type TipusClauBaileys = (typeof TIPUS_CLAUS_BAILEYS)[number];

/** Tipus i id de la fila de les credencials a l'emmagatzematge. */
export const TIPUS_CREDS = "creds";
export const ID_CREDS = "creds";
export const NOM_FITXER_CREDS = "creds.json";

/** Prefixos ordenats del més llarg al més curt ("sender-key-memory" abans que "sender-key"). */
const PREFIXOS = [...TIPUS_CLAUS_BAILEYS].sort((a, b) => b.length - a.length);

/** Pre-keys que es conserven per sota de l'últim id pujat (2 × INITIAL_PREKEY_COUNT de Baileys, 812). */
export const PREKEYS_A_CONSERVAR_PER_DEFECTE = 1624;

/** Mateixa transformació que `fixFileName` de Baileys. */
export function normalitzaIdClau(id: string): string {
  return id.replace(/\//g, "__").replace(/:/g, "-");
}

export type FitxerAuth =
  | { categoria: "creds"; tipus: typeof TIPUS_CREDS; clauId: typeof ID_CREDS }
  | { categoria: TipusClauBaileys; tipus: TipusClauBaileys; clauId: string };

/**
 * Reconeix un nom de fitxer de l'estat de Baileys. Retorna null per a qualsevol
 * altre fitxer (docker-compose.yml, .env…): la migració i la neteja només toquen
 * els fitxers reconeguts.
 */
export function analitzaNomFitxer(nom: string): FitxerAuth | null {
  if (nom.includes("/") || nom.includes("\\")) return null;
  if (nom === NOM_FITXER_CREDS) return { categoria: "creds", tipus: TIPUS_CREDS, clauId: ID_CREDS };
  if (!nom.endsWith(".json")) return null;
  const base = nom.slice(0, -".json".length);
  for (const tipus of PREFIXOS) {
    if (base.startsWith(`${tipus}-`)) {
      const clauId = base.slice(tipus.length + 1);
      if (!clauId) return null;
      // El tipus "sender-key" no s'ha de confondre amb "sender-key-memory" (ja provat abans)
      return { categoria: tipus, tipus, clauId };
    }
  }
  return null;
}

/** Nom de fitxer que Baileys donaria a una clau (inversa d'analitzaNomFitxer). */
export function nomFitxerClau(tipus: string, id: string): string {
  if (tipus === TIPUS_CREDS) return NOM_FITXER_CREDS;
  return `${normalitzaIdClau(tipus)}-${normalitzaIdClau(id)}.json`;
}

export interface ComptadorsPreKey {
  nextPreKeyId?: number;
  firstUnuploadedPreKeyId?: number;
}

/**
 * Límit (exclòs) per sota del qual un pre-key es considera obsolet, o null si no
 * es pot determinar amb seguretat.
 *
 * Baileys esborra cada pre-key quan un contacte el consumeix (removePreKey), però
 * no esborra mai els que el servidor ha descartat: cada cop que el servidor diu que
 * en té 0 se'n generen i pugen 812 de nous (INITIAL_PREKEY_COUNT) i els anteriors
 * es queden al disc per sempre. El servidor només en guarda una finestra recent
 * (≤ ~817), sempre amb ids per sota de `firstUnuploadedPreKeyId`. Es conserven els
 * `conserva` últims ids pujats (per defecte 1624, el doble del lot inicial) i tots
 * els generats que encara no s'han pujat. Si mai s'esborrés un pre-key que el
 * servidor encara oferís, el contacte rebria un error de desxifratge i Baileys
 * enviaria un «retry receipt» amb un pre-key nou: el missatge es recupera.
 */
export function limitPreKeysObsolets(
  creds: ComptadorsPreKey | null | undefined,
  conserva = PREKEYS_A_CONSERVAR_PER_DEFECTE
): number | null {
  if (!creds) return null;
  const { nextPreKeyId, firstUnuploadedPreKeyId } = creds;
  if (!Number.isSafeInteger(nextPreKeyId) || !Number.isSafeInteger(firstUnuploadedPreKeyId)) return null;
  if (!Number.isSafeInteger(conserva) || conserva < 0) return null;
  const limit = Math.min(nextPreKeyId as number, firstUnuploadedPreKeyId as number) - conserva;
  return limit > 1 ? limit : null;
}

/** Ids (en text) de pre-keys obsolets segons limitPreKeysObsolets. Els ids no numèrics no es toquen mai. */
export function preKeysObsolets(
  ids: Iterable<string>,
  creds: ComptadorsPreKey | null | undefined,
  conserva = PREKEYS_A_CONSERVAR_PER_DEFECTE
): string[] {
  const limit = limitPreKeysObsolets(creds, conserva);
  if (limit === null) return [];
  const sortida: string[] = [];
  for (const id of ids) {
    if (!/^\d{1,15}$/.test(id)) continue;
    if (Number(id) < limit) sortida.push(id);
  }
  return sortida;
}

export interface ClassificacioFitxers {
  /** Fitxers reconeguts de Baileys (inclou creds.json). */
  reconeguts: string[];
  /** Fitxers que no són de Baileys (no es toquen mai). */
  ignorats: string[];
  /** Recompte per categoria (creds, pre-key, session, lid-mapping…). */
  perCategoria: Record<string, number>;
  teCreds: boolean;
  /** Fitxers de pre-keys obsolets (només si es coneix creds). */
  preKeysObsolets: string[];
}

/** Classifica els noms d'un directori. `creds` són les credencials llegides de creds.json (si n'hi ha). */
export function classificaFitxers(
  noms: Iterable<string>,
  creds?: ComptadorsPreKey | null,
  conserva = PREKEYS_A_CONSERVAR_PER_DEFECTE
): ClassificacioFitxers {
  const reconeguts: string[] = [];
  const ignorats: string[] = [];
  const perCategoria: Record<string, number> = {};
  const preKeyPerId = new Map<string, string>();
  let teCreds = false;
  for (const nom of noms) {
    const f = analitzaNomFitxer(nom);
    if (!f) {
      ignorats.push(nom);
      continue;
    }
    reconeguts.push(nom);
    perCategoria[f.categoria] = (perCategoria[f.categoria] ?? 0) + 1;
    if (f.categoria === "creds") teCreds = true;
    if (f.categoria === "pre-key") preKeyPerId.set(f.clauId, nom);
  }
  const obsolets = preKeysObsolets(preKeyPerId.keys(), creds, conserva).map((id) => preKeyPerId.get(id)!);
  return { reconeguts, ignorats, perCategoria, teCreds, preKeysObsolets: obsolets };
}

/** Marca de temps per als noms de les carpetes de còpia (AAAAMMDD-HHMMSS, UTC). */
export function marcaTemps(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-` +
    `${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`
  );
}
