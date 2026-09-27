/**
 * Adaptacions per canal — part pura (sense BD ni LLM): límits, format del fil
 * d'X, hashtags d'Instagram, prompt i validació. Es pot importar des del
 * client (comptadors) i es testeja a __tests__/drive-adaptacions.test.ts.
 */

export const CANALS = ["X", "INSTAGRAM", "WHATSAPP", "TELEGRAM", "NOTA_BREU"] as const;
export type Canal = (typeof CANALS)[number];

export const CANAL_INFO: Record<Canal, { label: string; max: number; ajuda: string }> = {
  X: { label: "Fil d'X", max: 280, ajuda: "Missatges numerats de 280 caràcters com a màxim" },
  INSTAGRAM: { label: "Instagram", max: 2200, ajuda: "Peu de foto amb hashtags" },
  WHATSAPP: { label: "WhatsApp", max: 4000, ajuda: "Format de WhatsApp (*negreta*, _cursiva_)" },
  TELEGRAM: { label: "Telegram", max: 4096, ajuda: "Missatge de canal" },
  NOTA_BREU: { label: "Nota breu", max: 1200, ajuda: "Nota de premsa curta" },
};

/** Separador entre missatges del fil d'X (text desat i editable). */
export const X_SEPARATOR = "\n\n---\n\n";
export const X_MAX_POSTS = 25;
export const MAX_HASHTAGS = 30;
/** Llargada màxima del text d'origen que s'envia al LLM */
export const MAX_SOURCE_CHARS = 12_000;

export function isCanal(v: unknown): v is Canal {
  return typeof v === "string" && (CANALS as readonly string[]).includes(v);
}

/** Caràcters visibles (punts de codi, no unitats UTF-16: els emojis compten 1). */
export function charLength(s: string): number {
  return Array.from(s).length;
}

/** Missatges d'un fil desat (separats per una línia "---"). */
export function splitThread(text: string): string[] {
  return text.split(/\n\s*-{3,}\s*\n/).map((p) => p.trim()).filter(Boolean);
}

const NUM_PREFIX = /^\s*\(?\d{1,2}\s*\/\s*\d{1,2}\)?[\s.:-]*/;

function sliceChars(s: string, n: number): string {
  return Array.from(s).slice(0, n).join("");
}

/** Parteix un text en trossos de ≤ max caràcters (per frases, després per paraules). */
export function chunkText(text: string, max: number): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (charLength(clean) <= max) return [clean];
  const out: string[] = [];
  let cur = "";
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ""; };
  const pieces = clean.split(/(?<=[.!?;:])\s+/);
  for (const piece of pieces) {
    const candidate = cur ? `${cur} ${piece}` : piece;
    if (charLength(candidate) <= max) { cur = candidate; continue; }
    push();
    if (charLength(piece) <= max) { cur = piece; continue; }
    for (const word of piece.split(" ")) {
      const c2 = cur ? `${cur} ${word}` : word;
      if (charLength(c2) <= max) { cur = c2; continue; }
      push();
      // Paraula més llarga que el límit (URL molt llarga…): es talla
      let w = word;
      while (charLength(w) > max) { out.push(sliceChars(w, max)); w = Array.from(w).slice(max).join(""); }
      cur = w;
    }
  }
  push();
  return out;
}

/**
 * Fil d'X: treu numeracions prèvies, parteix els missatges massa llargs i
 * numera "1/N " de manera que cada missatge (numeració inclosa) càpiga a `max`.
 */
export function fitXThread(posts: readonly string[], max = CANAL_INFO.X.max): string[] {
  const clean = posts.map((p) => p.replace(NUM_PREFIX, "").trim()).filter(Boolean);
  const reserve = "25/25 ".length;
  const parts = clean.flatMap((p) => chunkText(p, max - reserve)).slice(0, X_MAX_POSTS);
  const n = parts.length;
  if (n === 1) return parts;
  return parts.map((p, i) => `${i + 1}/${n} ${p}`);
}

export function formatXThread(posts: readonly string[]): string {
  return fitXThread(posts).join(X_SEPARATOR);
}

/** Hashtags normalitzats: "#Paraula", sense espais ni puntuació, únics, ≤ MAX_HASHTAGS. */
export function normalizeHashtags(tags: readonly unknown[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of tags) {
    if (typeof t !== "string") continue;
    const body = t.replace(/^#+/, "").normalize("NFC").replace(/[^0-9A-Za-z_\u00C0-\u024F]/g, "");
    if (!body || /^\d+$/.test(body)) continue;
    const key = body.toLocaleLowerCase("ca");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(`#${body}`);
    if (out.length >= MAX_HASHTAGS) break;
  }
  return out;
}

/** Peu d'Instagram: text + línia de hashtags, retallat a 2.200 caràcters. */
export function formatInstagram(caption: string, hashtags: readonly unknown[]): string {
  const tags = normalizeHashtags(hashtags).join(" ");
  const max = CANAL_INFO.INSTAGRAM.max;
  const room = tags ? max - charLength(tags) - 2 : max;
  let text = caption.trim();
  if (charLength(text) > room) text = `${sliceChars(text, Math.max(0, room - 1)).trimEnd()}…`;
  return tags ? `${text}\n\n${tags}` : text;
}

function truncateTo(s: string, max: number): string {
  const t = s.trim();
  return charLength(t) > max ? `${sliceChars(t, max - 1).trimEnd()}…` : t;
}

export function buildAdaptacionsPrompt(titol: string, text: string, canals: readonly Canal[]): string {
  const camps: string[] = [];
  if (canals.includes("X")) camps.push(`  "x": ["missatge 1", "missatge 2", ...]   // fil d'X de 3 a 8 missatges, cadascun de MENYS de 270 caràcters, SENSE numerar`);
  if (canals.includes("INSTAGRAM")) camps.push(`  "instagram": {"caption": "peu de foto proper, 2-4 paràgrafs curts, pot dur algun emoji", "hashtags": ["Tema", "Catalunya", ...]}   // 5-12 hashtags sense #`);
  if (canals.includes("WHATSAPP")) camps.push(`  "whatsapp": "missatge per a llistes de difusió en markdown (**negreta**), 600-1200 caràcters, amb 3-5 punts clau"`);
  if (canals.includes("TELEGRAM")) camps.push(`  "telegram": "missatge per a un canal de Telegram, titular en negreta i 2-4 paràgrafs, fins a 1500 caràcters"`);
  if (canals.includes("NOTA_BREU")) camps.push(`  "notaBreu": "nota de premsa breu (titular + entradeta + 1-2 paràgrafs), fins a 1100 caràcters"`);
  return `Ets el community manager d'un grup parlamentari català. Adapta el document següent a diversos canals de comunicació.

REGLES:
- Escriu en català correcte, to institucional però proper.
- No inventis dades: fes servir només el que diu el document.
- Respecta els límits de llargada de cada canal.

Respon NOMÉS amb un objecte JSON amb aquests camps:
{
${camps.join(",\n")}
}

DOCUMENT: ${titol}
${text.slice(0, MAX_SOURCE_CHARS)}`;
}

/**
 * Converteix la resposta del LLM en el text final de cada canal.
 * `toWhatsApp`: conversió markdown → format de WhatsApp (lib/whatsapp).
 */
export function parseAdaptacions(
  data: unknown,
  canals: readonly Canal[],
  toWhatsApp: (md: string) => string
): Partial<Record<Canal, string>> {
  const o = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const out: Partial<Record<Canal, string>> = {};
  for (const c of canals) {
    let text = "";
    switch (c) {
      case "X": {
        const raw = Array.isArray(o.x) ? o.x : typeof o.x === "string" ? splitThread(o.x) : [];
        text = formatXThread(raw.map(s));
        break;
      }
      case "INSTAGRAM": {
        const ig = o.instagram && typeof o.instagram === "object" ? (o.instagram as Record<string, unknown>) : {};
        const caption = s(ig.caption) || s(o.instagram);
        if (caption) text = formatInstagram(caption, Array.isArray(ig.hashtags) ? ig.hashtags : []);
        break;
      }
      case "WHATSAPP": text = truncateTo(toWhatsApp(s(o.whatsapp)), CANAL_INFO.WHATSAPP.max); break;
      case "TELEGRAM": text = truncateTo(s(o.telegram), CANAL_INFO.TELEGRAM.max); break;
      case "NOTA_BREU": text = truncateTo(s(o.notaBreu ?? o.nota_breu), CANAL_INFO.NOTA_BREU.max); break;
    }
    if (text) out[c] = text;
  }
  return out;
}

/** Valida un text editat a mà. null = correcte; si no, el missatge d'error. */
export function validaTextCanal(canal: Canal, text: string): string | null {
  if (!text.trim()) return "El text no pot ser buit";
  if (canal === "X") {
    const posts = splitThread(text);
    if (posts.length > X_MAX_POSTS) return `Com a màxim ${X_MAX_POSTS} missatges`;
    const llarg = posts.findIndex((p) => charLength(p) > CANAL_INFO.X.max);
    if (llarg >= 0) return `El missatge ${llarg + 1} supera els ${CANAL_INFO.X.max} caràcters`;
    return null;
  }
  if (charLength(text) > CANAL_INFO[canal].max) return `Supera els ${CANAL_INFO[canal].max} caràcters`;
  return null;
}
