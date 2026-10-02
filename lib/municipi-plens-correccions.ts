/**
 * Correcció de transcripcions (fase TRANSCRIPCIO) — part pura.
 *
 * `aplicarCorreccions` retorna la transcripció i les assignacions noves sense
 * tocar les originals; `previsualitzarCorreccions` descriu cada canvi (abans /
 * després) perquè l'administrador el revisi a la quarantena.
 * Tests a __tests__/municipi-plens-correccions.test.ts.
 */

import type { PleSegment, PleTranscripcio } from "./municipi-plens";
import type { Correccio } from "./municipi-plens-ia";

export interface EstatTranscripcio {
  transcripcio: PleTranscripcio;
  parlantsRegidors: Record<string, string>;
  segmentsRegidors: Record<string, string>;
}

export interface CanviTranscripcio {
  tipus: Correccio["tipus"];
  /** Índex del segment (abans d'aplicar res) */
  segment: number | null;
  inici: number | null;
  abans: string | null;
  despres: string | null;
  /** Atribució abans / després (regidorId, "" = no identificat, null = segons la veu) */
  abansRegidorId: string | null;
  despresRegidorId: string | null;
  speaker: string | null;
  /** SUBSTITUIR: segments afectats */
  afectats: number | null;
  motiu: string | null;
  /** Problema detectat (segment inexistent, text que no coincideix...) */
  avis: string | null;
}

const LLETRA = "A-Za-zÀ-ÖØ-öø-ÿ·'";

function escapa(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function reSubstitucio(cerca: string, paraulaSencera: boolean): RegExp {
  const e = escapa(cerca);
  return paraulaSencera ? new RegExp(`(^|[^${LLETRA}])${e}(?=$|[^${LLETRA}])`, "g") : new RegExp(e, "g");
}

function substitueix(text: string, cerca: string, substitut: string, paraulaSencera: boolean): string {
  return paraulaSencera
    ? text.replace(reSubstitucio(cerca, true), (_m, pre: string) => `${pre}${substitut}`)
    : text.replace(reSubstitucio(cerca, false), substitut);
}

function normalitza(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Proporció de paraules de `a` que apareixen a `b` (per validar divisions i textos originals). */
export function semblanca(a: string, b: string): number {
  const pa = normalitza(a).split(" ").filter(Boolean);
  if (!pa.length) return 1;
  const pb = new Set(normalitza(b).split(" ").filter(Boolean));
  return pa.filter((w) => pb.has(w)).length / pa.length;
}

function atribucio(i: number, seg: PleSegment, pr: Record<string, string>, sr: Record<string, string>): string | null {
  const f = sr[String(i)];
  if (f !== undefined) return f;
  return seg.speaker ? pr[seg.speaker] ?? null : null;
}

/** Descriu els canvis sobre l'estat actual, sense aplicar-los. */
export function previsualitzarCorreccions(estat: EstatTranscripcio, correccions: Correccio[]): CanviTranscripcio[] {
  const segs = estat.transcripcio.segments;
  const out: CanviTranscripcio[] = [];
  const base = (c: Correccio): CanviTranscripcio => ({
    tipus: c.tipus, segment: null, inici: null, abans: null, despres: null, abansRegidorId: null, despresRegidorId: null,
    speaker: null, afectats: null, motiu: c.motiu ?? null, avis: null,
  });
  for (const c of correccions) {
    const v = base(c);
    if (c.tipus === "PARLANT") {
      v.speaker = c.speaker;
      v.abansRegidorId = estat.parlantsRegidors[c.speaker] ?? null;
      v.despresRegidorId = c.regidorId;
      if (!segs.some((s) => s.speaker === c.speaker)) v.avis = `La veu ${c.speaker} no apareix a la transcripció`;
    } else if (c.tipus === "SUBSTITUIR") {
      const dins = c.segments ? new Set(c.segments) : null;
      let n = 0;
      let exemple: number | null = null;
      segs.forEach((s, i) => {
        if (dins && !dins.has(i)) return;
        if (substitueix(s.text, c.cerca, c.substitut, c.paraulaSencera) !== s.text) {
          n++;
          if (exemple === null) exemple = i;
        }
      });
      v.abans = c.cerca;
      v.despres = c.substitut;
      v.afectats = n;
      if (exemple !== null) {
        v.segment = exemple;
        v.inici = segs[exemple].start;
      }
      if (!n) v.avis = `«${c.cerca}» no apareix a la transcripció`;
    } else {
      const s = segs[c.segment];
      v.segment = c.segment;
      if (!s) {
        v.avis = `El segment #${c.segment} no existeix (la transcripció en té ${segs.length})`;
        out.push(v);
        continue;
      }
      v.inici = s.start;
      v.abans = s.text;
      v.speaker = s.speaker;
      v.abansRegidorId = atribucio(c.segment, s, estat.parlantsRegidors, estat.segmentsRegidors);
      if (c.tipus === "TEXT") {
        v.despres = c.textNou;
        v.despresRegidorId = v.abansRegidorId;
        if (c.textOriginal && semblanca(c.textOriginal, s.text) < 0.8) v.avis = "El text original indicat no coincideix amb el segment actual";
      } else if (c.tipus === "ATRIBUCIO") {
        v.despres = s.text;
        v.despresRegidorId = c.regidorId;
      } else if (c.tipus === "DIVIDIR") {
        v.despres = `${c.textPrimer}\n— ${c.textSegon}`;
        v.despresRegidorId = c.regidorIdSegon;
        if (semblanca(s.text, `${c.textPrimer} ${c.textSegon}`) < 0.8) v.avis = "Les dues parts no reprodueixen el text del segment";
      }
    }
    out.push(v);
  }
  return out;
}

/**
 * Aplica les correccions. Llença Error si alguna és inaplicable (segment
 * inexistent, divisió que no correspon al text...).
 */
export function aplicarCorreccions(estat: EstatTranscripcio, correccions: Correccio[]): EstatTranscripcio {
  const segs: PleSegment[] = estat.transcripcio.segments.map((s) => ({ ...s }));
  const pr = { ...estat.parlantsRegidors };
  let sr = { ...estat.segmentsRegidors };
  const comprova = (i: number) => {
    if (!segs[i]) throw new Error(`El segment #${i} no existeix`);
  };
  const ordre: Correccio["tipus"][] = ["PARLANT", "SUBSTITUIR", "TEXT", "ATRIBUCIO"];

  for (const tipus of ordre) {
    for (const c of correccions) {
      if (c.tipus !== tipus) continue;
      if (c.tipus === "PARLANT") {
        if (c.regidorId) pr[c.speaker] = c.regidorId;
        else delete pr[c.speaker];
      } else if (c.tipus === "SUBSTITUIR") {
        const dins = c.segments ? new Set(c.segments) : null;
        segs.forEach((s, i) => {
          if (!dins || dins.has(i)) s.text = substitueix(s.text, c.cerca, c.substitut, c.paraulaSencera);
        });
      } else if (c.tipus === "TEXT") {
        comprova(c.segment);
        segs[c.segment].text = c.textNou;
      } else if (c.tipus === "ATRIBUCIO") {
        comprova(c.segment);
        sr[String(c.segment)] = c.regidorId;
      }
    }
  }

  // Divisions: de l'últim segment al primer perquè els índexs anteriors no canviïn
  const divisions = correccions
    .filter((c): c is Extract<Correccio, { tipus: "DIVIDIR" }> => c.tipus === "DIVIDIR")
    .sort((a, b) => b.segment - a.segment);
  const vistos = new Set<number>();
  for (const d of divisions) {
    comprova(d.segment);
    if (vistos.has(d.segment)) throw new Error(`El segment #${d.segment} es divideix dues vegades`);
    vistos.add(d.segment);
    const s = segs[d.segment];
    if (semblanca(s.text, `${d.textPrimer} ${d.textSegon}`) < 0.8) throw new Error(`La divisió del segment #${d.segment} no reprodueix el seu text`);
    const durada = Math.max(0, s.end - s.start);
    const prop = d.textPrimer.length / Math.max(1, d.textPrimer.length + d.textSegon.length);
    const tall = d.tallSegons !== undefined && d.tallSegons > s.start && d.tallSegons < s.end ? d.tallSegons : s.start + durada * prop;
    const primer: PleSegment = { ...s, end: Math.round(tall * 100) / 100, text: d.textPrimer };
    const segon: PleSegment = { ...s, start: Math.round(tall * 100) / 100, text: d.textSegon };
    segs.splice(d.segment, 1, primer, segon);
    // Desplaça les correccions per segment posteriors
    const nou: Record<string, string> = {};
    for (const [k, v] of Object.entries(sr)) {
      const i = Number(k);
      nou[String(i > d.segment ? i + 1 : i)] = v;
    }
    sr = nou;
    if (d.regidorIdPrimer !== undefined) sr[String(d.segment)] = d.regidorIdPrimer;
    sr[String(d.segment + 1)] = d.regidorIdSegon;
  }

  return { transcripcio: { ...estat.transcripcio, segments: segs }, parlantsRegidors: pr, segmentsRegidors: sr };
}
