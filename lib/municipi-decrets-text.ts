/**
 * Extracció determinista de la data i el número d'un decret a partir del text
 * (importació i verificació de l'anàlisi IA) — part pura.
 *
 * Les dates numèriques dels decrets catalans són SEMPRE DD/MM/AAAA: «10/06/2026»
 * és el 10 de juny, mai el 6 d'octubre.
 */

const MESOS_CA: Record<string, number> = {
  gener: 1, febrer: 2, marc: 3, abril: 4, maig: 5, juny: 6,
  juliol: 7, agost: 8, setembre: 9, octubre: 10, novembre: 11, desembre: 12,
};

/** Date UTC si dia/mes/any formen una data real (2000-2100); si no, null. */
function dataValida(y: number, mo: number, d: number): Date | null {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 ? dt : null;
}

function darrera<T>(xs: T[]): T | null {
  return xs.length ? xs[xs.length - 1] : null;
}

/** Totes les dates numèriques DD/MM/AAAA (també amb «.» o «-») del text, en ordre. */
export function datesNumeriques(text: string): Date[] {
  const out: Date[] = [];
  for (const m of Array.from(text.matchAll(/\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})\b/g))) {
    const dt = dataValida(+m[3], +m[2], +m[1]);
    if (dt) out.push(dt);
  }
  return out;
}

/**
 * Data de signatura indicada explícitament: «Data: 10/06/2026» (peu de les
 * plataformes de signatura com esPublico Gestiona) o «Data de signatura: ...».
 * Si apareix a cada pàgina, és la mateixa: s'agafa la darrera.
 */
export function dataSignaturaExplicita(text: string): Date | null {
  const dates: Date[] = [];
  for (const m of Array.from(text.matchAll(/\bdata(?:\s+de\s+(?:signatura|la\s+signatura|resoluci[oó]))?\s*:\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})\b/gi))) {
    const dt = dataValida(+m[3], +m[2], +m[1]);
    if (dt) dates.push(dt);
  }
  return darrera(dates);
}

/** Dates escrites en català: «10 de juny de 2026», «20 d'octubre de 2025», «1 d’agost del 2026». */
export function datesEnLletres(text: string): Date[] {
  const out: Date[] = [];
  const norm = text.replace(/[‘’ʼ`´]/g, "'");
  for (const m of Array.from(norm.matchAll(/\b(\d{1,2})\s+d(?:e\s+|')\s*([a-zàçéèíòóú]+)\s+del?\s+(\d{4})\b/gi))) {
    const mes = MESOS_CA[m[2].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")];
    const dt = mes ? dataValida(+m[3], mes, +m[1]) : null;
    if (dt) out.push(dt);
  }
  return out;
}

/**
 * Data del decret: primer la de signatura explícita, després la darrera en
 * lletres (la de la signatura acostuma a ser al final), després la darrera
 * numèrica DD/MM/AAAA. null si no se'n troba cap (no s'inventa la d'avui).
 */
export function extreuDataDecret(text: string): Date | null {
  return dataSignaturaExplicita(text) ?? darrera(datesEnLletres(text)) ?? darrera(datesNumeriques(text));
}

/**
 * Número del decret: primer el del peu de signatura («Número: 2026-5085»),
 * després «Decret núm. 123/2026». Ignora les referències a normes («Reial
 * Decret 2568/1986»).
 */
export function extreuNumeroDecret(text: string): string | null {
  const peu = darrera(Array.from(text.matchAll(/\bn[úu]mero\s*:\s*([0-9]{1,6}(?:[-/][0-9A-Z]{1,8}){1,2})\b/gi)));
  if (peu) return peu[1];
  for (const m of Array.from(text.matchAll(/\b(reial\s+|real\s+)?(?:decret|resoluci[oó])[\s.:ºn°]*(?:núm\.?|num\.?|n[ºo°])?\s*([0-9]{1,6}(?:[-/][0-9A-Z]{1,8}){0,2})/gi))) {
    if (m[1]) continue;
    return m[2];
  }
  return null;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Corregeix la data que retorna la IA (YYYY-MM-DD) amb el text:
 *  - si el text té una data de signatura explícita, mana aquesta;
 *  - si la IA ha llegit una data DD/MM/AAAA del text com a MM/DD (dia i mes
 *    girats) i la data tal com la diu la IA no surt enlloc, es desgira.
 */
export function corregeixDataIA(dataIa: string | null, text: string): string | null {
  const explicita = dataSignaturaExplicita(text);
  if (explicita) return iso(explicita);
  if (!dataIa) return null;
  const m = dataIa.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dataIa;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (mo === d) return dataIa;
  const girada = dataValida(y, d, mo);
  if (!girada) return dataIa;
  const alText = new Set([...datesNumeriques(text), ...datesEnLletres(text)].map(iso));
  return !alText.has(dataIa) && alText.has(iso(girada)) ? iso(girada) : dataIa;
}
