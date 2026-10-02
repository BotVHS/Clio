/**
 * Fotos dels regidors per a l'informe PDF. NOMÉS servidor.
 *
 * Les fotos són URL externes (https) que l'administrador posa a la fitxa del
 * regidor. Es descarreguen amb límits (temps, mida, només imatges, mai xarxa
 * interna), es retallen en un cercle petit amb sharp i s'incrusten com a
 * data URI. Una foto que falla simplement no surt. Memòria cau per URL.
 */

import sharp from "sharp";
import { esUrlPublica } from "../municipi-plens";
import { logger } from "../logger";

const MIDA_PX = 120;
const MAX_BYTES = 4 * 1024 * 1024;
const TEMPS_MS = 5_000;
const CONCURRENCIA = 6;
const CACHE_MAX = 300;

/** url → data URI (o null si ha fallat; es reintenta passada una hora) */
const cache = new Map<string, { valor: string | null; at: number }>();

async function descarrega(url: string): Promise<Buffer | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(TEMPS_MS), headers: { Accept: "image/*" } });
  if (!res.ok || !res.body) return null;
  if (!esUrlPublica(res.url)) return null;
  if (!(res.headers.get("content-type") ?? "").toLowerCase().startsWith("image/")) return null;
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
  const parts: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) {
      await reader.cancel().catch(() => null);
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

/** Retall circular (PNG amb transparència), centrat a la cara aproximadament (terç superior). */
async function cercle(buf: Buffer): Promise<string> {
  const mascara = Buffer.from(`<svg width="${MIDA_PX}" height="${MIDA_PX}"><circle cx="${MIDA_PX / 2}" cy="${MIDA_PX / 2}" r="${MIDA_PX / 2}" fill="#fff"/></svg>`);
  const png = await sharp(buf, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(MIDA_PX, MIDA_PX, { fit: "cover", position: "attention" })
    .composite([{ input: mascara, blend: "dest-in" }])
    .png({ compressionLevel: 9 })
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

async function foto(url: string): Promise<string | null> {
  const c = cache.get(url);
  if (c && (c.valor || Date.now() - c.at < 3600_000)) return c.valor;
  let valor: string | null = null;
  try {
    const buf = await descarrega(url);
    if (buf) valor = await cercle(buf);
  } catch (e) {
    logger.warn({ err: e, url }, "[informe-ple] no s'ha pogut obtenir la foto del regidor");
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(url, { valor, at: Date.now() });
  return valor;
}

/** id del regidor → data URI de la foto (només els que en tenen una de vàlida). */
export async function fotosRegidors(regidors: { id: string; foto: string | null }[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const pendents = regidors.filter((r) => r.foto && /^https:\/\//i.test(r.foto) && esUrlPublica(r.foto));
  for (let i = 0; i < pendents.length; i += CONCURRENCIA) {
    const tanda = pendents.slice(i, i + CONCURRENCIA);
    const res = await Promise.all(tanda.map((r) => foto(r.foto!)));
    tanda.forEach((r, j) => {
      if (res[j]) out.set(r.id, res[j]!);
    });
  }
  return out;
}
