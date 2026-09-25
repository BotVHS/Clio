/**
 * Mencions (@) als comentaris del Drive. Lògica pura: s'usa al servidor (per
 * notificar) i al client (autocompletat i renderització com a xips).
 *
 * Format emmagatzemat al text del comentari: `@[Nom Visible](userId)`.
 * També s'accepta `@nom` escrit a mà: es resol contra el directori d'usuaris
 * (vegeu matchPlainMentions).
 */

/** `@[Nom](id)`: nom sense `]` ni salts de línia; id tipus cuid. */
const TOKEN_SOURCE = String.raw`@\[([^\]\n]{1,100})\]\(([A-Za-z0-9_-]{1,64})\)`;

export interface MentionToken {
  nom: string;
  userId: string;
}

export type MentionSegment =
  | { type: "text"; text: string }
  | { type: "mention"; nom: string; userId: string };

/** Construeix el token que es desa al text. Treu els caràcters que el trencarien. */
export function formatMention(nom: string, userId: string): string {
  const clean = nom.replace(/[\[\]\n\r()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "usuari";
  return `@[${clean}](${userId})`;
}

/** Tokens `@[Nom](userId)` del text, sense repetir usuaris (ordre d'aparició). */
export function parseMentionTokens(text: string): MentionToken[] {
  const out: MentionToken[] = [];
  const seen = new Set<string>();
  for (const m of Array.from(text.matchAll(new RegExp(TOKEN_SOURCE, "g")))) {
    const userId = m[2];
    if (seen.has(userId)) continue;
    seen.add(userId);
    out.push({ nom: m[1].trim(), userId });
  }
  return out;
}

/**
 * Mencions escrites a mà (`@nom`, `@nom.cognom`), fora dels tokens. No compta
 * les adreces de correu (`joan@exemple.cat`): la `@` ha d'anar a l'inici o
 * després d'un espai o signe de puntuació.
 */
export function extractPlainMentions(text: string): string[] {
  const stripped = text.replace(new RegExp(TOKEN_SOURCE, "g"), " ");
  const out: string[] = [];
  const seen = new Set<string>();
  // RegExp construïda (no literal): el flag "u" amb target antic de tsc
  const re = new RegExp(String.raw`(^|[\s(,;:!?¡¿"'«])@([\p{L}\p{N}][\p{L}\p{N}._-]{0,63})`, "gu");
  for (const m of Array.from(stripped.matchAll(re))) {
    const handle = m[2].replace(/[._-]+$/, "");
    const key = normalizeHandle(handle);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(handle);
  }
  return out;
}

/** Minúscules, sense accents ni separadors (per comparar noms i handles). */
export function normalizeHandle(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Resol handles `@nom` contra una llista d'usuaris. Un handle coincideix amb un
 * usuari si és (normalitzat) el nom complet sense espais, la part local del
 * correu, o el primer nom — aquest darrer només si no és ambigu.
 * Retorna els ids trobats (sense repetir).
 */
export function matchPlainMentions(
  handles: readonly string[],
  users: ReadonlyArray<{ id: string; name: string | null; email?: string | null }>
): string[] {
  const out = new Set<string>();
  for (const h of handles) {
    const key = normalizeHandle(h);
    if (!key) continue;
    const exact = users.filter(
      (u) =>
        (u.name && normalizeHandle(u.name) === key) ||
        (u.email && normalizeHandle(u.email.split("@")[0]) === key)
    );
    if (exact.length === 1) { out.add(exact[0].id); continue; }
    if (exact.length > 1) continue; // ambigu: no es notifica ningú
    const byFirst = users.filter((u) => u.name && normalizeHandle(u.name.trim().split(/\s+/)[0]) === key);
    if (byFirst.length === 1) out.add(byFirst[0].id);
  }
  return Array.from(out);
}

/** Divideix el text en trossos de text i mencions (per renderitzar xips). */
export function splitMentionSegments(text: string): MentionSegment[] {
  const out: MentionSegment[] = [];
  let last = 0;
  for (const m of Array.from(text.matchAll(new RegExp(TOKEN_SOURCE, "g")))) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ type: "text", text: text.slice(last, idx) });
    out.push({ type: "mention", nom: m[1].trim(), userId: m[2] });
    last = idx + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

/** Text pla (per a notificacions, correus...): `@[Nom](id)` → `@Nom`. */
export function mentionsToPlainText(text: string): string {
  return text.replace(new RegExp(TOKEN_SOURCE, "g"), (_m, nom: string) => `@${nom.trim()}`);
}

/**
 * Consulta d'autocompletat activa just abans del cursor: `@jo|` → "jo".
 * null si el cursor no és dins d'una menció en curs.
 */
export function activeMentionQuery(text: string, caret: number): { query: string; start: number } | null {
  const before = text.slice(0, caret);
  const m = new RegExp(String.raw`(^|[\s(,;:!?¡¿"'«])@([\p{L}\p{N}._-]{0,40})$`, "u").exec(before);
  if (!m) return null;
  const start = before.length - m[2].length - 1;
  return { query: m[2], start };
}
