/**
 * Etiquetes de confidencialitat del Drive (part pura, sense BD: la poden
 * importar el client, el servidor i els tests).
 *
 * Nivells (ordre creixent): PUBLIC < INTERN < CONFIDENCIAL < SECRET.
 *  - Cada node pot tenir una etiqueta explícita (`DriveNode.classificacio`) o
 *    null (hereta).
 *  - Etiqueta EFECTIVA = la més alta de les etiquetes explícites del node i
 *    de tots els seus avantpassats; si no n'hi ha cap, INTERN.
 *
 * Matriu de polítiques:
 *
 *   | Regla                    | PUBLIC | INTERN | CONFIDENCIAL          | SECRET                 |
 *   |--------------------------|--------|--------|-----------------------|------------------------|
 *   | Enllaç públic            |  sí    |  sí    |  no                   |  no                    |
 *   | Descàrrega / bytes crus  |  sí    |  sí    |  amb drive.exportar   |  només propietari/admin|
 *   | IA externa (Anthropic…)  |  sí    |  sí    |  no (només Ollama)    |  no                    |
 *   | Embeddings externs       |  sí    |  sí    |  no                   |  no                    |
 *   | Text extret / fragments  |  sí    |  sí    |  sí                   |  no (s'esborren)       |
 *   | Eines MCP                |  sí    |  sí    |  sí                   |  ocult                 |
 *   | Caducitat comparticions  |  —     |  —     |  obligatòria ≤ 90 dies|  obligatòria ≤ 30 dies |
 *   | Xifratge en repòs        |  opc.  |  opc.  |  sí (ENCRYPTION_KEY)  |  sí (ENCRYPTION_KEY)   |
 *
 * (Descàrrega CONFIDENCIAL: les rutes de descàrrega ja exigeixen drive.exportar
 * a tots els nivells; aquí només es modela la restricció addicional de SECRET.)
 */

export const CLASSIFICACIONS = ["PUBLIC", "INTERN", "CONFIDENCIAL", "SECRET"] as const;
export type Classificacio = (typeof CLASSIFICACIONS)[number];

export const DEFAULT_CLASSIFICACIO: Classificacio = "INTERN";

export const CLASSIFICACIO_LABELS: Record<Classificacio, string> = {
  PUBLIC: "Públic",
  INTERN: "Intern",
  CONFIDENCIAL: "Confidencial",
  SECRET: "Secret",
};

export const CLASSIFICACIO_DESCRIPCIONS: Record<Classificacio, string> = {
  PUBLIC: "Es pot difondre fora de l'organització",
  INTERN: "Només per a l'equip (per defecte)",
  CONFIDENCIAL: "Xifrat, sense IA externa ni enllaços públics; comparticions ≤ 90 dies",
  SECRET: "Xifrat, només el propietari el pot descarregar, ocult a MCP, sense text extret; comparticions ≤ 30 dies",
};

export function isClassificacio(v: unknown): v is Classificacio {
  return typeof v === "string" && (CLASSIFICACIONS as readonly string[]).includes(v);
}

/** Posició dins l'ordre (PUBLIC=0 … SECRET=3); -1 si no és vàlida. */
export function classificacioRank(c: string | null | undefined): number {
  return c ? (CLASSIFICACIONS as readonly string[]).indexOf(c) : -1;
}

/** La més alta de dues etiquetes (null/invàlides s'ignoren). */
export function maxClassificacio(
  a: string | null | undefined,
  b: string | null | undefined
): Classificacio | null {
  const ra = classificacioRank(a);
  const rb = classificacioRank(b);
  if (ra < 0 && rb < 0) return null;
  return CLASSIFICACIONS[Math.max(ra, rb)];
}

/** La més alta de les etiquetes explícites d'una cadena (null si cap). */
export function highestExplicit(chain: readonly { classificacio?: string | null }[]): Classificacio | null {
  let out: Classificacio | null = null;
  for (const r of chain) out = maxClassificacio(out, r.classificacio);
  return out;
}

/** Etiqueta efectiva d'un node a partir de la seva cadena d'avantpassats (node primer). */
export function effectiveClassificacio(chain: readonly { classificacio?: string | null }[]): Classificacio {
  return highestExplicit(chain) ?? DEFAULT_CLASSIFICACIO;
}

export function isAtLeast(c: string | null | undefined, min: Classificacio): boolean {
  return classificacioRank(c ?? DEFAULT_CLASSIFICACIO) >= classificacioRank(min);
}

// ─── Regles ──────────────────────────────────────────────────────────────────

/** Es pot crear/usar un enllaç públic (lectura) per a aquest nivell? */
export function canPublicLink(c: Classificacio): boolean {
  return c === "PUBLIC" || c === "INTERN";
}

/** Sol·licitud de fitxers (enllaç públic només de pujada): no revela contingut; prohibida a SECRET. */
export function canFileRequest(c: Classificacio): boolean {
  return c !== "SECRET";
}

/**
 * Pot descarregar (o obtenir els bytes crus)? SECRET: només propietari o admin.
 * La resta: qui el pot veure (les rutes exigeixen, a més, drive.exportar).
 */
export function canDownloadClassificacio(c: Classificacio, who: { isOwner: boolean; isAdmin: boolean }): boolean {
  if (c === "SECRET") return who.isOwner || who.isAdmin;
  return true;
}

/** Es pot enviar text del document a una IA externa (Anthropic, embeddings OpenAI…)? */
export function allowExternalAI(c: Classificacio): boolean {
  return classificacioRank(c) < classificacioRank("CONFIDENCIAL");
}

/** Visible a les eines MCP? */
export function allowMCP(c: Classificacio): boolean {
  return c !== "SECRET";
}

/** Es pot desar text extret / resum / embeddings / fragments? */
export function allowTextProcessing(c: Classificacio): boolean {
  return c !== "SECRET";
}

/** Durada màxima (dies) de les comparticions; null = sense límit (caducitat opcional). */
export function maxShareDays(c: Classificacio): number | null {
  if (c === "SECRET") return 30;
  if (c === "CONFIDENCIAL") return 90;
  return null;
}

/** Cal xifrar en repòs els fitxers d'aquest nivell? (`encryptAll` = DRIVE_ENCRYPT_ALL=1) */
export function requiresEncryption(c: Classificacio, encryptAll = false): boolean {
  return encryptAll || isAtLeast(c, "CONFIDENCIAL");
}

export type ShareExpiryResult =
  | { ok: true; expiresAt: Date | null; capped: boolean }
  | { ok: false; error: string; maxDays: number };

/**
 * Caducitat efectiva d'una compartició segons l'etiqueta: sense límit → la
 * demanada (o cap). Amb límit: si no se'n demana cap, la màxima; si la demanada
 * supera el màxim → error.
 */
export function resolveShareExpiry(c: Classificacio, requested: Date | null, now = new Date()): ShareExpiryResult {
  const max = maxShareDays(c);
  if (max === null) return { ok: true, expiresAt: requested, capped: false };
  const limit = new Date(now.getTime() + max * 24 * 60 * 60 * 1000);
  if (!requested) return { ok: true, expiresAt: limit, capped: true };
  // 1 minut de marge per al rellotge del client
  if (requested.getTime() > limit.getTime() + 60_000) {
    return {
      ok: false,
      maxDays: max,
      error: `Els elements ${CLASSIFICACIO_LABELS[c].toLowerCase()}s només es poden compartir com a màxim ${max} dies`,
    };
  }
  return { ok: true, expiresAt: requested, capped: false };
}

export type ChangeDecision =
  | { ok: true; direction: "raise" | "lower" | "same"; before: Classificacio; after: Classificacio }
  | { ok: false; error: string; direction: "raise" | "lower" };

/**
 * Canvi d'etiqueta explícita d'un node.
 *  - `chain`: cadena actual (node primer) amb les etiquetes explícites.
 *  - `next`: nova etiqueta explícita (null = heretar).
 * Pujar (o mantenir) l'etiqueta efectiva: canManage. Baixar-la: només el
 * propietari o un ADMIN (una compartició amb permís de gestió no n'hi ha prou).
 */
export function decideClassificacioChange(
  chain: readonly { classificacio?: string | null }[],
  next: Classificacio | null,
  who: { isOwner: boolean; isAdmin: boolean; canManage: boolean }
): ChangeDecision {
  const before = effectiveClassificacio(chain);
  const after = maxClassificacio(highestExplicit(chain.slice(1)), next) ?? DEFAULT_CLASSIFICACIO;
  const rb = classificacioRank(before);
  const ra = classificacioRank(after);
  const direction = ra > rb ? "raise" : ra < rb ? "lower" : "same";
  // Treure/rebaixar l'etiqueta explícita d'un node amb la mateixa efectiva també és "baixar" a nivell de node
  const ownBefore = classificacioRank(chain[0]?.classificacio);
  const ownAfter = classificacioRank(next);
  const lowersOwn = ownAfter < ownBefore;
  if (!who.canManage && !who.isAdmin) {
    return { ok: false, error: "Només el propietari o un administrador poden canviar l'etiqueta", direction: direction === "lower" ? "lower" : "raise" };
  }
  if ((direction === "lower" || lowersOwn) && !who.isOwner && !who.isAdmin) {
    return { ok: false, error: "Només el propietari o un administrador poden rebaixar l'etiqueta", direction: "lower" };
  }
  return { ok: true, direction, before, after };
}

/** Missatge d'error comú quan una política bloqueja una acció. */
export function policyMessage(rule: DrivePolicyRule, c: Classificacio): string {
  const nivell = CLASSIFICACIO_LABELS[c].toLowerCase();
  switch (rule) {
    case "PUBLIC_LINK":
      return `No es poden crear enllaços públics d'elements amb l'etiqueta «${nivell}»`;
    case "FILE_REQUEST":
      return `No es poden crear sol·licituds de fitxers en carpetes amb l'etiqueta «${nivell}»`;
    case "DOWNLOAD":
      return `Només el propietari pot descarregar elements amb l'etiqueta «${nivell}»`;
    case "EXTERNAL_AI":
      return `Els elements amb l'etiqueta «${nivell}» no es poden enviar a una IA externa`;
    case "MCP":
      return `Els elements amb l'etiqueta «${nivell}» no són accessibles des de MCP`;
    case "SHARE_EXPIRY":
      return `Les comparticions d'elements «${nivell}» han de caducar`;
    case "ENCRYPTION_SIZE":
      return `El fitxer és massa gran per xifrar-lo (etiqueta «${nivell}»)`;
    case "CLASSIFICATION":
      return "Només el propietari o un administrador poden rebaixar l'etiqueta";
  }
}

export type DrivePolicyRule =
  | "PUBLIC_LINK"
  | "FILE_REQUEST"
  | "DOWNLOAD"
  | "EXTERNAL_AI"
  | "MCP"
  | "SHARE_EXPIRY"
  | "ENCRYPTION_SIZE"
  | "CLASSIFICATION";
