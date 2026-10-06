/**
 * Arxiu en brut de les respostes de parlament.cat — part pura (sense BD ni disc).
 *
 * - `clauPeticio`: identitat estable d'una petició (mètode + URL sense
 *   paràmetres volàtils de sessió APEX + parts estables del cos). Dues
 *   peticions amb la mateixa clau i el mateix contingut (sha256) no es desen
 *   dues vegades: només se n'actualitza `vistAt`/`vegades`. Si el contingut
 *   canvia, es desa una fila nova (historial de canvis).
 * - `fontDeUrl` / `clauObjecte`: classificació per a la pantalla «Dades brutes».
 * - `onDesar`: DB (gzip) per al JSON/HTML petit; disc per als binaris i grans.
 * - `decisioArxiu`: què fer amb una resposta nova davant de la darrera desada.
 */

import { createHash } from "node:crypto";

/** Paràmetres d'URL que canvien a cada sessió APEX i no identifiquen el contingut. */
const PARAMS_VOLATILS = new Set(["p_instance", "session", "cs", "p_debug", "_", "x-ts"]);
/** Camps del cos POST d'APEX que són de sessió (no del contingut demanat). */
const COS_VOLATIL = new Set(["p_instance", "p_json", "salt", "protected", "p_debug"]);

export function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** URL sense paràmetres volàtils, amb els paràmetres ordenats i sense fragment. */
export function normalitzaUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return url.split("#")[0];
  }
  u.hash = "";
  const params = Array.from(u.searchParams.entries())
    .filter(([k]) => !PARAMS_VOLATILS.has(k.toLowerCase()))
    .map(([k, v]) => {
      // p_context=siap-cerca/<alias>/<instance>: l'instància és de sessió
      if (k === "p_context") return [k, v.replace(/\/\d+$/, "")] as const;
      return [k, v] as const;
    })
    .sort(([a, va], [b, vb]) => (a === b ? va.localeCompare(vb) : a.localeCompare(b)));
  const qs = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  return `${u.protocol}//${u.host}${u.pathname}${qs ? `?${qs}` : ""}`;
}

/**
 * Parts estables del cos d'una petició POST (formulari APEX): treu els camps de
 * sessió i, del p_json, en conserva només els valors dels ítems enviats.
 */
export function cosEstable(body: string | null | undefined): string {
  if (!body) return "";
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(body);
  } catch {
    return body.slice(0, 4000);
  }
  const parts: string[] = [];
  for (const [k, v] of Array.from(params.entries())) {
    if (COS_VOLATIL.has(k)) continue;
    parts.push(`${k}=${v}`);
  }
  const pj = params.get("p_json");
  if (pj) {
    try {
      const j = JSON.parse(pj) as { pageItems?: { itemsToSubmit?: Array<{ n: string; v: unknown }> } };
      const items = (j.pageItems?.itemsToSubmit ?? []).map((i) => `${i.n}=${typeof i.v === "string" ? i.v : JSON.stringify(i.v)}`);
      parts.push(...items);
    } catch {
      /* cos no JSON: s'ignora */
    }
  }
  return parts.sort().join("&");
}

/** Clau (sha256) d'una petició: mètode + URL normalitzada + cos estable. */
export function clauPeticio(metode: string, url: string, body?: string | null): string {
  const m = (metode || "GET").toUpperCase();
  return sha256(`${m} ${normalitzaUrl(url)}\n${m === "GET" ? "" : cosEstable(body)}`);
}

/** Cos de la petició que es desa (sense dades de sessió), retallat. */
export function peticioPerDesar(body: string | null | undefined): string | null {
  const c = cosEstable(body);
  return c ? c.slice(0, 4000) : null;
}

export type FontRaw = "siap-api" | "siap-apex" | "siap-document" | "canal" | "web" | "socrata" | "altre";

export const FONT_RAW_LABELS: Record<FontRaw, string> = {
  "siap-api": "API JSON del SIAP",
  "siap-apex": "Cercadors APEX del SIAP",
  "siap-document": "Documents (PDF)",
  canal: "Canal Parlament",
  web: "Web parlament.cat",
  socrata: "Dades obertes (Socrata)",
  altre: "Altres",
};

/** Font d'origen d'una URL. */
export function fontDeUrl(url: string): FontRaw {
  const u = url.toLowerCase();
  if (/\/api\/siapcerca\/v1\/document|\/document\?|\.pdf(\?|#|$)/.test(u)) return "siap-document";
  if (/\/api\/siap(cerca)?\//.test(u)) return "siap-api";
  if (/\/ext\/(r\/|wwv_flow)/.test(u)) return "siap-apex";
  if (/canalparlament|\/canal\b|watchity|\.m3u8/.test(u)) return "canal";
  if (/socrata|analisi\.transparenciacatalunya|dadesobertes|\.gencat\.cat\/resource/.test(u)) return "socrata";
  if (/parlament\.cat/.test(u)) return "web";
  return "altre";
}

/** Identificador de l'objecte demanat (numTram, id_document, p_codi, p_od0...) si n'hi ha. */
export function clauObjecte(url: string, body?: string | null): string | null {
  const text = `${url}\n${cosEstable(body)}`;
  const doc = text.match(/id_document=(\d+)/i)?.[1];
  if (doc) return `doc:${doc}`;
  const tram = decodeURIComponent(text).match(/(\d{3}-\d{5}\/\d{1,2})/)?.[1];
  if (tram) return tram;
  const od = text.match(/p_od0=(\d+)/i)?.[1];
  if (od) return `od:${od}`;
  const codi = text.match(/p_codi=(\d+)/i)?.[1];
  if (codi) return `codi:${codi}`;
  const video = text.match(/(?:p15_id_video|id_video|videoId)=(\d+)/i)?.[1];
  if (video) return `video:${video}`;
  return null;
}

/** Mida màxima del cos que es desa a la BD (comprimit); per sobre, a disc. */
export const MAX_DB_BYTES = 256 * 1024;

/** Tipus de contingut que no val la pena arxivar (segments de vídeo/àudio, imatges). */
export function esIgnorable(contentType: string | null | undefined, url: string): boolean {
  const ct = (contentType ?? "").toLowerCase();
  if (/^(video|audio|image)\//.test(ct)) return true;
  if (/\.(ts|m4s|mp4|mp3|aac|jpg|jpeg|png|gif|webp)(\?|$)/i.test(url)) return true;
  return false;
}

/** On es desa el cos: BD (gzip) per al text petit; disc per als binaris o grans. */
export function onDesar(contentType: string | null | undefined, mida: number): "db" | "disc" {
  const ct = (contentType ?? "").toLowerCase();
  const textual = !ct || /json|html|xml|text|csv|javascript|mpegurl/.test(ct);
  if (!textual) return "disc";
  return mida > MAX_DB_BYTES ? "disc" : "db";
}

/** Camí relatiu (dins de DRIVE_ROOT_PATH) del fitxer d'un contingut. */
export function camiFitxer(sha: string, data: Date): string {
  const y = String(data.getUTCFullYear());
  const m = String(data.getUTCMonth() + 1).padStart(2, "0");
  return `parlament-raw/${y}/${m}/${sha}.gz`;
}

export type DecisioArxiu =
  /** Ja hi és (mateixa petició i mateix contingut): només vistAt/vegades */
  | { accio: "VIST"; id: string }
  /** Contingut nou per a aquesta petició; `reutilitzaCos` si un altre registre ja té el mateix sha */
  | { accio: "NOU"; reutilitzaCos: boolean };

/**
 * Què fer amb una resposta: si ja hi ha una fila amb la mateixa clau i sha,
 * VIST; si no, NOU (i es pot reutilitzar el cos d'una altra fila amb el mateix
 * sha, de manera que el contingut idèntic només ocupa espai una vegada).
 */
export function decisioArxiu(
  existentMateixaClau: { id: string } | null,
  existeixSha: boolean
): DecisioArxiu {
  if (existentMateixaClau) return { accio: "VIST", id: existentMateixaClau.id };
  return { accio: "NOU", reutilitzaCos: existeixSha };
}

/** Dies de retenció de l'historial (0 = per sempre). PARLAMENT_RAW_RETENCIO_DIES. */
export function diesRetencio(env: Record<string, string | undefined> = process.env): number {
  const n = parseInt(env.PARLAMENT_RAW_RETENCIO_DIES ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Arxiu activat (per defecte sí; PARLAMENT_RAW_DESACTIVAT=1 l'apaga). */
export function arxiuActiu(env: Record<string, string | undefined> = process.env): boolean {
  if (env.PARLAMENT_RAW_DESACTIVAT === "1" || env.PARLAMENT_RAW_DESACTIVAT === "true") return false;
  if (env.NODE_ENV === "test" && env.PARLAMENT_RAW_TEST !== "1") return false;
  return true;
}

/** Mida màxima (bytes) d'una resposta que s'arxiva (PARLAMENT_RAW_MAX_MB, 80 per defecte). */
export function midaMaxima(env: Record<string, string | undefined> = process.env): number {
  const n = parseFloat(env.PARLAMENT_RAW_MAX_MB ?? "");
  return Math.round((Number.isFinite(n) && n > 0 ? n : 80) * 1024 * 1024);
}
