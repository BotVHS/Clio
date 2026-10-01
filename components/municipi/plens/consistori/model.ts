/**
 * Lògica de presentació de l'historial del consistori (part pura, client):
 * dates de dia, qui tenia l'acta en una data, grup en una data i la llista
 * cronològica de canvis (relleus, baixes i canvis de grup).
 *
 * Les dates de l'API són ISO a les 00:00 UTC. Treballem amb dies "YYYY-MM-DD"
 * i formatem sempre en UTC perquè cap zona horària no mogui el dia.
 */

import {
  GRUP_NO_ADSCRIT,
  grupEnData,
  regidorActiuEnData,
  type Adscripcio,
  type GrupMunicipal,
  type Regidor,
} from "@/lib/municipi-grups";
import { COLOR_SENSE_GRUP } from "../regidors-ui";

/** Gris neutre dels regidors no adscrits (diferent del «sense grup»). */
export const COLOR_NO_ADSCRIT = "#94a3b8";

export const MOTIUS_BAIXA = ["Renúncia", "Defunció", "Incompatibilitat", "Altres"] as const;

// ─── Dates ───────────────────────────────────────────────────────────────────

/** Avui en format "YYYY-MM-DD" (dia local de l'usuari). */
export function avuiDia(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** ISO de l'API → "YYYY-MM-DD" (o "" si no n'hi ha). */
export function diaDe(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

/** "YYYY-MM-DD" → Date a migdia UTC (dins del dia, sigui quina sigui la zona). */
export function dataDeDia(dia: string): Date {
  return new Date(`${dia}T12:00:00Z`);
}

export function esDiaValid(dia: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) && !isNaN(new Date(`${dia}T00:00:00Z`).getTime());
}

/** Dia anterior ("YYYY-MM-DD"). */
export function diaAnterior(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Dia següent ("YYYY-MM-DD"). */
export function diaSeguent(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const FMT_LLARG = new Intl.DateTimeFormat("ca", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const FMT_CURT = new Intl.DateTimeFormat("ca", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "15 de març de 2024" (llarg) o "15 de març 2024" (curt). Accepta ISO o "YYYY-MM-DD". */
export function formatDia(v: string | null | undefined, llarg = false): string {
  const dia = diaDe(v);
  if (!dia || !esDiaValid(dia)) return "";
  return (llarg ? FMT_LLARG : FMT_CURT).format(new Date(`${dia}T00:00:00Z`));
}

/** "el 15 de març de 2024" / "l'1 d'abril de 2024" (apostrofació de l'article davant d'1 i 11). */
export function elDia(v: string | null | undefined): string {
  const t = formatDia(v, true);
  if (!t) return "";
  return /^(1|11)\b/.test(t) ? `l'${t}` : `el ${t}`;
}

/**
 * Data amb preposició i article: ambArticle("de", d) → "del 15 de març del 2024"
 * o "de l'1 d'abril del 2024"; ambArticle("a", d) → "al 15…" / "a l'1…".
 */
export function ambArticle(prep: "de" | "a", v: string | null | undefined, llarg = true): string {
  const t = formatDia(v, llarg);
  if (!t) return "";
  if (/^(1|11)\b/.test(t)) return `${prep} l'${t}`;
  return `${prep === "de" ? "del" : "al"} ${t}`;
}

// ─── Qui hi era i amb quin grup ──────────────────────────────────────────────

/**
 * Tenia l'acta el dia `dia`? Avui, els regidors marcats com a inactius sense
 * data de baixa (dades antigues) també compten com a fora.
 */
export function enCarrec(r: Regidor, dia: string, esAvui: boolean): boolean {
  if (!regidorActiuEnData(r, dataDeDia(dia))) return false;
  if (esAvui && !r.dataBaixa && !r.actiu) return false;
  return true;
}

/** Ja havia deixat l'acta el dia `dia` (i no era una entrada posterior). */
export function haviaSortit(r: Regidor, dia: string, esAvui: boolean): boolean {
  if (enCarrec(r, dia, esAvui)) return false;
  const baixa = diaDe(r.dataBaixa);
  if (baixa) return baixa <= dia;
  return !r.actiu;
}

export type ClauGrup = string; // grupId | GRUP_NO_ADSCRIT | "" (sense grup)

/** Clau del grup del regidor en un dia: grupId existent, GRUP_NO_ADSCRIT o "" (sense grup). */
export function clauGrupEnDia(r: Regidor, dia: string, grupPerId: Map<string, GrupMunicipal>): ClauGrup {
  const g = grupEnData(r, dataDeDia(dia));
  if (g === GRUP_NO_ADSCRIT) return GRUP_NO_ADSCRIT;
  return g && grupPerId.has(g) ? g : "";
}

export interface InfoGrup {
  nom: string;
  curt: string;
  color: string;
  grup: GrupMunicipal | null;
}

export function infoClau(clau: ClauGrup | null, grupPerId: Map<string, GrupMunicipal>): InfoGrup {
  if (clau === GRUP_NO_ADSCRIT) return { nom: "No adscrit/a", curt: "No adscrit/a", color: COLOR_NO_ADSCRIT, grup: null };
  const g = clau ? grupPerId.get(clau) : undefined;
  if (g) return { nom: g.nom, curt: g.sigles || g.nom, color: g.color, grup: g };
  return { nom: "Sense grup", curt: "Sense grup", color: COLOR_SENSE_GRUP, grup: null };
}

export function clauTram(a: Pick<Adscripcio, "tipus" | "grupId">): ClauGrup {
  return a.tipus === "NO_ADSCRIT" ? GRUP_NO_ADSCRIT : a.tipus === "GRUP" ? a.grupId ?? "" : "";
}

/** Trams de l'historial; sense historial, un únic tram amb la situació actual. */
export function tramsDe(r: Regidor): Array<Pick<Adscripcio, "grupId" | "tipus" | "desde" | "fins" | "notes"> & { id: string }> {
  if (r.adscripcions.length) return r.adscripcions;
  return [
    {
      id: `${r.id}-actual`,
      grupId: r.noAdscrit ? null : r.grupId,
      tipus: r.noAdscrit ? "NO_ADSCRIT" : r.grupId ? "GRUP" : "SENSE_GRUP",
      desde: r.dataAlta,
      fins: r.dataBaixa,
      notes: null,
    },
  ];
}

// ─── Canvis al consistori ────────────────────────────────────────────────────

export type CanviConsistori =
  | { tipus: "relleu"; key: string; dia: string; sortint: Regidor | null; entrant: Regidor; motiu: string | null }
  | { tipus: "baixa"; key: string; dia: string; sortint: Regidor; motiu: string | null }
  | { tipus: "grup"; key: string; dia: string; regidor: Regidor; de: ClauGrup; a: ClauGrup; notes: string | null };

/** Tots els canvis, del més recent al més antic. */
export function canvisConsistori(regidors: Regidor[]): CanviConsistori[] {
  const perId = new Map(regidors.map((r) => [r.id, r]));
  const out: CanviConsistori[] = [];
  const substituits = new Set<string>();

  for (const r of regidors) {
    if (!r.substitueixId) continue;
    const sortint = perId.get(r.substitueixId) ?? null;
    const dia = diaDe(r.dataAlta) || diaDe(sortint?.dataBaixa);
    if (!dia) continue;
    substituits.add(r.substitueixId);
    out.push({ tipus: "relleu", key: `relleu-${r.id}`, dia, sortint, entrant: r, motiu: sortint?.motiuBaixa ?? null });
  }
  for (const r of regidors) {
    if (!r.dataBaixa || substituits.has(r.id)) continue;
    out.push({ tipus: "baixa", key: `baixa-${r.id}`, dia: diaDe(r.dataBaixa), sortint: r, motiu: r.motiuBaixa });
  }
  for (const r of regidors) {
    const trams = r.adscripcions;
    for (let i = 1; i < trams.length; i++) {
      const t = trams[i];
      const dia = diaDe(t.desde);
      if (!dia) continue;
      const de = clauTram(trams[i - 1]);
      const a = clauTram(t);
      if (de === a) continue;
      out.push({ tipus: "grup", key: `grup-${t.id}`, dia, regidor: r, de, a, notes: t.notes });
    }
  }
  return out.sort((x, y) => (x.dia < y.dia ? 1 : x.dia > y.dia ? -1 : 0));
}
