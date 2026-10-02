/**
 * Cerca Global dels plens — peces de client compartides pels dos modes
 * (filtres, construcció de la URL, memòria del mode i ressaltat dels termes).
 * El contracte de l'API és a lib/municipi-plens-cerca.ts.
 */

import type { CercaHit, CercaHitTipus } from "@/lib/municipi-plens-cerca";

export type ModeCerca = "rapida" | "ia";

const CLAU_MODE = "clio.plens.cerca.mode";

export function llegeixMode(): ModeCerca {
  try {
    return window.localStorage.getItem(CLAU_MODE) === "ia" ? "ia" : "rapida";
  } catch {
    return "rapida";
  }
}

export function desaMode(mode: ModeCerca) {
  try {
    window.localStorage.setItem(CLAU_MODE, mode);
  } catch {
    /* mode privat o emmagatzematge ple: no passa res */
  }
}

/** Tipus filtrables a la cerca ràpida (els decrets només amb permís). */
export type TipusFiltrable = Extract<CercaHitTipus, "transcripcio" | "ple" | "decret">;

export interface FiltresCerca {
  /** Buit = tots */
  tipus: TipusFiltrable[];
  regidorId: string;
  grupId: string;
  /** "YYYY-MM" o "" */
  desde: string;
  fins: string;
}

export const FILTRES_BUITS: FiltresCerca = { tipus: [], regidorId: "", grupId: "", desde: "", fins: "" };

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function mesValid(v: string): boolean {
  return MES_RE.test(v);
}

/** Cert si l'interval de mesos està girat (desde posterior a fins). */
export function periodeInvertit(f: Pick<FiltresCerca, "desde" | "fins">): boolean {
  return mesValid(f.desde) && mesValid(f.fins) && f.desde > f.fins;
}

/** Nombre de filtres actius sense comptar els tipus (per al botó «Filtres»). */
export function nFiltresAvancats(f: FiltresCerca): number {
  return [f.regidorId, f.grupId, mesValid(f.desde) ? f.desde : "", mesValid(f.fins) ? f.fins : ""].filter(Boolean).length;
}

/** Filtres comuns (regidor, grup, període) en el format de l'API. */
export function filtresApi(f: FiltresCerca): { regidorId?: string; grupId?: string; desde?: string; fins?: string } {
  const out: { regidorId?: string; grupId?: string; desde?: string; fins?: string } = {};
  if (f.regidorId) out.regidorId = f.regidorId;
  if (f.grupId) out.grupId = f.grupId;
  // Un interval girat no s'envia (el formulari ja avisa)
  if (!periodeInvertit(f)) {
    if (mesValid(f.desde)) out.desde = f.desde;
    if (mesValid(f.fins)) out.fins = f.fins;
  }
  return out;
}

export function urlCercaRapida(apiBase: string, q: string, f: FiltresCerca): string {
  const p = new URLSearchParams({ q });
  if (f.tipus.length) p.set("tipus", f.tipus.join(","));
  for (const [k, v] of Object.entries(filtresApi(f))) if (v) p.set(k, v);
  return `${apiBase}/plens/cerca?${p.toString()}`;
}

// ─── Ressaltat ───────────────────────────────────────────────────────────────

/** Minúscules i sense diacrítics, conservant la correspondència d'índexs amb l'original. */
function plega(text: string): { plegat: string; idx: number[] } {
  let plegat = "";
  const idx: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = text[i].normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (let k = 0; k < f.length; k++) {
      plegat += f[k];
      idx.push(i);
    }
  }
  return { plegat, idx };
}

function plegaTerme(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * Trams [inici, fi) del text que coincideixen amb algun terme (sense tenir en
 * compte majúscules ni accents), ordenats i fusionats.
 */
export function tramsCoincidents(text: string, termes: string[]): [number, number][] {
  if (!text || termes.length === 0) return [];
  const { plegat, idx } = plega(text);
  const trams: [number, number][] = [];
  for (const t of termes) {
    const tp = plegaTerme(t);
    if (tp.length < 2) continue;
    let from = 0;
    while (from <= plegat.length - tp.length) {
      const p = plegat.indexOf(tp, from);
      if (p < 0) break;
      trams.push([idx[p], idx[p + tp.length - 1] + 1]);
      from = p + tp.length;
    }
  }
  trams.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const t of trams) {
    const last = out[out.length - 1];
    if (last && t[0] <= last[1]) last[1] = Math.max(last[1], t[1]);
    else out.push([t[0], t[1]]);
  }
  return out;
}

// ─── Agrupació ───────────────────────────────────────────────────────────────

export interface GrupHits {
  key: string;
  pleId: string | null;
  hits: CercaHit[];
  /** Millor puntuació del grup (per ordenar-los) */
  millor: number;
}

/** Agrupa els resultats per ple (els que no en tenen, cadascun sol), ordenats per rellevància. */
export function agrupaPerPle(hits: CercaHit[]): GrupHits[] {
  const m = new Map<string, GrupHits>();
  for (const h of hits) {
    const key = h.pleId ? `ple:${h.pleId}` : `${h.tipus}:${h.id}`;
    const g = m.get(key);
    if (g) {
      g.hits.push(h);
      g.millor = Math.max(g.millor, h.score);
    } else m.set(key, { key, pleId: h.pleId, hits: [h], millor: h.score });
  }
  const grups = Array.from(m.values());
  for (const g of grups) {
    // Dins d'un ple: la fitxa del ple primer i després per ordre de vídeo
    g.hits.sort((a, b) => Number(b.tipus === "ple") - Number(a.tipus === "ple") || (a.inici ?? 0) - (b.inici ?? 0));
  }
  return grups.sort((a, b) => b.millor - a.millor);
}
