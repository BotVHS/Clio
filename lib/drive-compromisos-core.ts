/**
 * Compromisos i coherència — part PURA (sense BD ni xarxa, testejada a
 * __tests__/drive-compromisos.test.ts).
 *
 *  - Pas 1 (extracció): prompt per fragment, validació zod de la resposta i
 *    comprovació que la cita és LITERAL del fragment; deduplicació; límit.
 *  - Pas 2 (classificació): prompt amb les afirmacions i les fonts numerades,
 *    validació zod i regla dura: cap veredicte (CONSISTENT/CONTRADICCIO/MATISACIO)
 *    sense una cita literal d'una font proporcionada → NO_VERIFICABLE.
 *  - Filtre per lector: les fonts que el lector no pot veure s'amaguen.
 */

import { z } from "zod";

// ─── Tipus ────────────────────────────────────────────────────────────────────

export const TIPUS_AFIRMACIO = ["promesa", "xifra", "data", "persona", "posicio"] as const;
export type TipusAfirmacio = (typeof TIPUS_AFIRMACIO)[number];

export const VEREDICTES = ["CONSISTENT", "CONTRADICCIO", "MATISACIO", "NOVA", "NO_VERIFICABLE"] as const;
export type Veredicte = (typeof VEREDICTES)[number];
/** Veredictes que afirmen una relació amb una posició prèvia: exigeixen font citada. */
export const VEREDICTES_AMB_FONT: readonly Veredicte[] = ["CONSISTENT", "CONTRADICCIO", "MATISACIO"];

export type TipusFont = "intervencio" | "coneixement" | "drive";

/** Afirmació extreta del document (pas 1). */
export interface Afirmacio {
  id: string;
  tipus: TipusAfirmacio;
  text: string;
  /** Cita literal del document */
  cita: string;
  chunkIdx: number;
}

/** Font candidata recuperada per a una afirmació (pas 2). */
export interface FontCandidata {
  /** Clau curta dins del prompt: "F1", "F2"… (única per afirmació) */
  clau: string;
  tipus: TipusFont;
  id: string;
  titol: string;
  /** Data ISO (o null) */
  data: string | null;
  /** Text que es mostra al model (i contra el qual es verifica la cita) */
  text: string;
  score: number;
  /** Fragment (només drive): índex del DriveChunk */
  idx?: number;
}

/** Font citada al resultat final. */
export interface FontCitada {
  tipus: TipusFont;
  id: string;
  titol: string;
  data: string | null;
  /** Cita literal de la font */
  fragment: string;
  url: string;
}

export interface AfirmacioAvaluada extends Afirmacio {
  veredicte: Veredicte;
  explicacio: string;
  fonts: FontCitada[];
  requereixRevisioHumana: true;
}

export interface CompromisosResultat {
  versio: 1;
  generatAt: string;
  node: { id: string; nom: string };
  models: { extraccio: string; classificacio: string };
  afirmacions: AfirmacioAvaluada[];
  totals: Record<Veredicte, number>;
  avisos: string[];
}

/** Progrés desat a `resultat` mentre l'estat és PENDENT. */
export interface CompromisosProgres {
  progres: { fase: "extraccio" | "recuperacio" | "classificacio"; fet: number; total: number };
}

export const MAX_AFIRMACIONS = 30;

// ─── Normalització i cites ────────────────────────────────────────────────────

/** Minúscules, sense diacrítics, cometes i guions unificats, espais col·lapsats. */
export function normalitza(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[‘’´`]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/(\w)-\s*\n\s*(\w)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** La cita apareix literalment (normalitzada) dins del text? Mínim 8 caràcters. */
export function citaLiteral(cita: string, text: string): boolean {
  const c = normalitza(cita).replace(/^["'.…\s]+|["'.…\s]+$/g, "");
  if (c.length < 8) return false;
  return normalitza(text).includes(c);
}

function tokens(text: string): string[] {
  return normalitza(text).split(/[^a-z0-9·]+/).filter((t) => t.length > 2);
}

/** Similitud de Jaccard entre els conjunts de paraules de dos textos. */
export function jaccard(a: string, b: string): number {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  if (!A.size && !B.size) return 1;
  let inter = 0;
  A.forEach((t) => { if (B.has(t)) inter++; });
  return inter / (A.size + B.size - inter);
}

/**
 * Deduplica afirmacions (mateix text/cita normalitzats o Jaccard ≥ llindar amb
 * una de ja acceptada del mateix tipus), conserva l'ordre, limita a `max` i
 * reassigna ids estables c1…cN.
 */
export function dedupeAfirmacions(items: Omit<Afirmacio, "id">[], max = MAX_AFIRMACIONS, llindar = 0.8): Afirmacio[] {
  const out: Afirmacio[] = [];
  const vistos = new Set<string>();
  for (const it of items) {
    if (out.length >= max) break;
    const kText = normalitza(it.text);
    const kCita = normalitza(it.cita);
    if (!kText || vistos.has(kText) || vistos.has(`cita:${kCita}`)) continue;
    if (out.some((o) => o.tipus === it.tipus && jaccard(o.text, it.text) >= llindar)) continue;
    vistos.add(kText);
    vistos.add(`cita:${kCita}`);
    out.push({ ...it, id: `c${out.length + 1}` });
  }
  return out;
}

/**
 * Tros de `text` (~`mida` caràcters) amb més paraules en comú amb `consulta`.
 * Per a fonts amb un sol embedding (intervencions, base de coneixement).
 */
export function millorFragment(text: string, consulta: string, mida = 900): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= mida) return t;
  const q = new Set(tokens(consulta));
  const pas = Math.floor(mida / 2);
  let millor = 0, millorScore = -1;
  for (let i = 0; i < t.length; i += pas) {
    const finestra = t.slice(i, i + mida);
    const score = tokens(finestra).filter((w) => q.has(w)).length;
    if (score > millorScore) { millor = i; millorScore = score; }
    if (i + mida >= t.length) break;
  }
  // Alinea a inici de paraula
  let start = millor;
  if (start > 0) { const sp = t.indexOf(" ", start); if (sp !== -1 && sp - start < 40) start = sp + 1; }
  return t.slice(start, start + mida);
}

// ─── JSON robust ──────────────────────────────────────────────────────────────

/** Extreu el primer objecte/array JSON d'una resposta de LLM (amb o sense fences). */
export function extreuJson(raw: string): unknown {
  const cleaned = raw.replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(cleaned); } catch { /* continua */ }
  const obj = cleaned.indexOf("{");
  const arr = cleaned.indexOf("[");
  const start = obj === -1 ? arr : arr === -1 ? obj : Math.min(obj, arr);
  if (start === -1) throw new Error("Resposta sense JSON");
  const close = cleaned[start] === "{" ? "}" : "]";
  const end = cleaned.lastIndexOf(close);
  if (end <= start) throw new Error("Resposta sense JSON");
  return JSON.parse(cleaned.slice(start, end + 1));
}

// ─── Pas 1: extracció ────────────────────────────────────────────────────────

export const EXTRACCIO_SYSTEM = `Ets un assessor polític que analitza documents interns d'un grup parlamentari català.
Extreu les AFIRMACIONS VERIFICABLES del fragment: compromisos o promeses, xifres, dates, persones esmentades amb un rol o acció, i posicions polítiques explícites.

Respon ÚNICAMENT amb JSON vàlid, sense cap text addicional:
{"afirmacions":[{"tipus":"promesa|xifra|data|persona|posicio","text":"reformulació breu i autocontinguda (català)","cita":"còpia LITERAL i exacta d'un tros del fragment"}]}

REGLES:
- "cita" ha de ser un tros copiat caràcter per caràcter del fragment (entre 8 i 300 caràcters). Si no pots citar-ho literalment, NO ho incloguis.
- Només afirmacions amb contingut polític o factual rellevant; ignora fórmules de cortesia, índexs i capçaleres.
- Màxim 8 afirmacions per fragment. Si no n'hi ha cap, retorna {"afirmacions":[]}.
- No inventis res que no digui el fragment.`;

export function buildExtraccioPrompt(nomDocument: string, chunkIdx: number, text: string): string {
  return `Document: ${nomDocument}\nFragment núm. ${chunkIdx + 1}\n\n<<<FRAGMENT\n${text}\nFRAGMENT>>>`;
}

const AfirmacioLlmSchema = z.object({
  tipus: z.string(),
  text: z.string().min(3).max(600),
  cita: z.string().min(1).max(1200),
});
export const ExtraccioSchema = z.object({ afirmacions: z.array(z.unknown()).max(50) });

function tipusValid(t: string): TipusAfirmacio | null {
  const n = normalitza(t);
  if ((TIPUS_AFIRMACIO as readonly string[]).includes(n)) return n as TipusAfirmacio;
  if (n.startsWith("prom") || n.startsWith("compr")) return "promesa";
  if (n.startsWith("posic") || n.startsWith("posicio")) return "posicio";
  return null;
}

/**
 * Valida la resposta del pas 1 per a un fragment. Descarta elements mal formats,
 * de tipus desconegut o amb una cita que no és literal del fragment.
 */
export function parseExtraccio(raw: string, chunkText: string, chunkIdx: number): {
  afirmacions: Omit<Afirmacio, "id">[];
  descartades: number;
} {
  const parsed = ExtraccioSchema.safeParse(extreuJson(raw));
  if (!parsed.success) throw new Error("Format d'extracció invàlid");
  const afirmacions: Omit<Afirmacio, "id">[] = [];
  let descartades = 0;
  for (const el of parsed.data.afirmacions) {
    const a = AfirmacioLlmSchema.safeParse(el);
    const tipus = a.success ? tipusValid(a.data.tipus) : null;
    if (!a.success || !tipus || !citaLiteral(a.data.cita, chunkText)) {
      descartades++;
      continue;
    }
    afirmacions.push({ tipus, text: a.data.text.trim(), cita: a.data.cita.trim(), chunkIdx });
  }
  return { afirmacions, descartades };
}

// ─── Pas 2: classificació ────────────────────────────────────────────────────

export const CLASSIFICACIO_SYSTEM = `Ets l'assessor de coherència d'un grup parlamentari català. Per a cada afirmació d'un document nou, compara-la amb les FONTS (les nostres intervencions parlamentàries, documents de la base de coneixement i altres documents interns) i classifica-la:

- CONSISTENT: una font diu el mateix o hi és plenament coherent.
- CONTRADICCIO: una font afirma el contrari o una xifra/data/persona incompatible.
- MATISACIO: una font hi està relacionada però amb diferències de grau, abast, xifra o condicions.
- NOVA: cap font tracta aquest tema; és una posició o dada nova.
- NO_VERIFICABLE: les fonts són massa ambigües per decidir.

Respon ÚNICAMENT amb JSON vàlid:
{"resultats":[{"id":"c1","veredicte":"CONSISTENT|CONTRADICCIO|MATISACIO|NOVA|NO_VERIFICABLE","fonts":[{"clau":"F1","cita":"còpia LITERAL d'un tros de la font F1"}],"explicacio":"1-2 frases en català"}]}

REGLES ESTRICTES:
- CONSISTENT, CONTRADICCIO i MATISACIO EXIGEIXEN almenys una font amb una "cita" copiada literalment (8-300 caràcters) del text d'aquella font. Sense cita literal, fes servir NO_VERIFICABLE.
- Fes servir només les claus de font llistades sota cada afirmació.
- No inventis fonts ni dades. Sigues prudent: davant del dubte, MATISACIO o NO_VERIFICABLE.
- Retorna un resultat per a cada id rebut.`;

/** Mida màxima del text de cada font dins del prompt. */
export const FONT_PROMPT_CHARS = 900;

export function buildClassificacioPrompt(
  items: Array<{ afirmacio: Afirmacio; fonts: FontCandidata[] }>
): string {
  const blocs = items.map(({ afirmacio: a, fonts }) => {
    const fontsTxt = fonts.length
      ? fonts
          .map((f) => {
            const etiqueta = f.tipus === "intervencio" ? "Intervenció" : f.tipus === "coneixement" ? "Base de coneixement" : "Document Drive";
            return `  [${f.clau}] ${etiqueta} — ${f.titol}${f.data ? ` (${f.data.slice(0, 10)})` : ""}\n  """${f.text.slice(0, FONT_PROMPT_CHARS)}"""`;
          })
          .join("\n")
      : "  (cap font trobada)";
    return `### Afirmació ${a.id} [${a.tipus}]\nText: ${a.text}\nCita del document: "${a.cita}"\nFonts:\n${fontsTxt}`;
  });
  return `Classifica aquestes ${items.length} afirmacions:\n\n${blocs.join("\n\n")}`;
}

const ResultatLlmSchema = z.object({
  id: z.string(),
  veredicte: z.string(),
  fonts: z.array(z.object({ clau: z.string(), cita: z.string().optional().default("") })).optional().default([]),
  explicacio: z.string().optional().default(""),
});
export const ClassificacioSchema = z.object({ resultats: z.array(z.unknown()) });

export function urlFont(tipus: TipusFont, id: string): string {
  if (tipus === "intervencio") return `/intervencio/${encodeURIComponent(id)}`;
  if (tipus === "coneixement") return `/coneixement/${encodeURIComponent(id)}`;
  return `/arxius?obrir=${encodeURIComponent(id)}`;
}

/**
 * Valida la resposta del pas 2 i hi aplica les regles dures. Les afirmacions
 * sense resultat vàlid queden NO_VERIFICABLE.
 */
export function aplicaClassificacio(
  raw: string,
  items: Array<{ afirmacio: Afirmacio; fonts: FontCandidata[] }>
): AfirmacioAvaluada[] {
  let resultats: unknown[] = [];
  try {
    const parsed = ClassificacioSchema.safeParse(extreuJson(raw));
    if (parsed.success) resultats = parsed.data.resultats;
  } catch { /* tot NO_VERIFICABLE */ }

  const perId = new Map<string, z.infer<typeof ResultatLlmSchema>>();
  for (const r of resultats) {
    const ok = ResultatLlmSchema.safeParse(r);
    if (ok.success && !perId.has(ok.data.id)) perId.set(ok.data.id, ok.data);
  }

  return items.map(({ afirmacio, fonts }) => {
    const r = perId.get(afirmacio.id);
    const base = { ...afirmacio, requereixRevisioHumana: true as const };
    if (!r) {
      return { ...base, veredicte: "NO_VERIFICABLE" as const, explicacio: "El model no ha retornat cap valoració vàlida.", fonts: [] };
    }
    const veredicte = (VEREDICTES as readonly string[]).includes(r.veredicte.toUpperCase())
      ? (r.veredicte.toUpperCase() as Veredicte)
      : "NO_VERIFICABLE";
    const perClau = new Map(fonts.map((f) => [f.clau, f]));
    const citades: FontCitada[] = [];
    const vistes = new Set<string>();
    for (const fc of r.fonts) {
      const f = perClau.get(fc.clau.trim().replace(/^\[|\]$/g, ""));
      if (!f || vistes.has(f.clau)) continue;
      // La cita s'ha de trobar al text que el model ha vist
      if (!fc.cita || !citaLiteral(fc.cita, f.text.slice(0, FONT_PROMPT_CHARS))) continue;
      vistes.add(f.clau);
      citades.push({ tipus: f.tipus, id: f.id, titol: f.titol, data: f.data, fragment: fc.cita.trim(), url: urlFont(f.tipus, f.id) });
    }
    const explicacio = r.explicacio.trim().slice(0, 1000);
    if (VEREDICTES_AMB_FONT.includes(veredicte) && !citades.length) {
      return {
        ...base,
        veredicte: "NO_VERIFICABLE" as const,
        explicacio: `Sense cita literal verificable d'una font (el model proposava ${veredicte}). ${explicacio}`.trim(),
        fonts: [],
      };
    }
    return { ...base, veredicte, explicacio, fonts: citades };
  });
}

export function comptaVeredictes(afs: Pick<AfirmacioAvaluada, "veredicte">[]): Record<Veredicte, number> {
  const t = Object.fromEntries(VEREDICTES.map((v) => [v, 0])) as Record<Veredicte, number>;
  for (const a of afs) t[a.veredicte]++;
  return t;
}

// ─── Clau de versió ───────────────────────────────────────────────────────────

export function clauVersio(node: { sha256: string | null; updatedAt: Date }): string {
  return node.sha256 ? `sha:${node.sha256}` : `upd:${node.updatedAt.toISOString()}`;
}

// ─── Filtre per lector ────────────────────────────────────────────────────────

export interface VisibilitatLector {
  intervencions: boolean;
  coneixement: boolean;
  /** Ids de nodes Drive que el lector pot veure (d'entre les fonts) */
  driveVisibles: ReadonlySet<string>;
}

/** Ids de nodes Drive citats com a font (per calcular-ne l'accés d'un lector). */
export function driveIdsCitats(r: CompromisosResultat): string[] {
  const s = new Set<string>();
  for (const a of r.afirmacions) for (const f of a.fonts) if (f.tipus === "drive") s.add(f.id);
  return Array.from(s);
}

/**
 * Amaga les fonts que el lector no pot veure. Si un veredicte amb font es queda
 * sense cap font visible, es mostra com a NO_VERIFICABLE sense l'explicació
 * (que podria revelar-ne el contingut).
 */
export function filtraPerLector(r: CompromisosResultat, v: VisibilitatLector): CompromisosResultat {
  let amagades = 0;
  const afirmacions = r.afirmacions.map((a) => {
    const fonts = a.fonts.filter((f) => {
      const ok = f.tipus === "intervencio" ? v.intervencions : f.tipus === "coneixement" ? v.coneixement : v.driveVisibles.has(f.id);
      if (!ok) amagades++;
      return ok;
    });
    if (fonts.length === a.fonts.length) return a;
    if (VEREDICTES_AMB_FONT.includes(a.veredicte) && !fonts.length) {
      return { ...a, veredicte: "NO_VERIFICABLE" as const, explicacio: "Les fonts d'aquesta valoració no són accessibles per a tu.", fonts };
    }
    return { ...a, fonts };
  });
  return {
    ...r,
    afirmacions,
    totals: comptaVeredictes(afirmacions),
    avisos: amagades ? [...r.avisos, `S'han amagat ${amagades} fonts a les quals no tens accés.`] : r.avisos,
  };
}

// ─── Informe (DOCX) ───────────────────────────────────────────────────────────

export const ETIQUETA_TIPUS: Record<TipusAfirmacio, string> = {
  promesa: "Promeses i compromisos",
  xifra: "Xifres",
  data: "Dates",
  persona: "Persones",
  posicio: "Posicions",
};

export const ETIQUETA_VEREDICTE: Record<Veredicte, string> = {
  CONSISTENT: "Consistent",
  CONTRADICCIO: "Contradicció",
  MATISACIO: "Matisació",
  NOVA: "Nova",
  NO_VERIFICABLE: "No verificable",
};

/** Agrupa per tipus (ordre fix) i, dins de cada grup, contradiccions primer. */
export function agrupaPerTipus(afs: AfirmacioAvaluada[]): Array<{ tipus: TipusAfirmacio; items: AfirmacioAvaluada[] }> {
  const ordre: Record<Veredicte, number> = { CONTRADICCIO: 0, MATISACIO: 1, NO_VERIFICABLE: 2, NOVA: 3, CONSISTENT: 4 };
  return TIPUS_AFIRMACIO.map((tipus) => ({
    tipus,
    items: afs.filter((a) => a.tipus === tipus).sort((a, b) => ordre[a.veredicte] - ordre[b.veredicte]),
  })).filter((g) => g.items.length);
}

/** Nom del fitxer de l'informe, al costat de l'original. */
export function nomInforme(nomOriginal: string, data = new Date()): string {
  const base = nomOriginal.replace(/\.[^./\\]{1,8}$/, "").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120);
  return `${base} - compromisos i coherència ${data.toISOString().slice(0, 10)}.docx`;
}
