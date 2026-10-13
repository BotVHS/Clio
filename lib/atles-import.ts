/**
 * Atles — importació CSV/XLSX: lectura, reconeixement de columnes i resolució de
 * municipis (mòdul PUR; la lectura XLSX i l'aplicació a la BD són a
 * lib/atles-import-servei.ts).
 *
 * Coincidència per codi INE (5 xifres) o Idescat (6); si només hi ha el nom, es resol
 * amb lib/atles-noms.ts (nom oficial, sinònim, prefix únic) i, si no és segur, la fila
 * queda en error amb els candidats proposats ("Vic → Vic (08298)?").
 */

import { normalitza, resolNom, type IndexNoms } from "./atles-noms";
import type { AtlesImportTipus } from "./atles-contracte";

export const MAX_FILES_IMPORT = 20000;

/** Llegeix un CSV (separador ; , o tabulador detectat a la capçalera; cometes dobles; BOM). */
export function llegeixCsv(text: string): { capcalera: string[]; files: string[][] } {
  const t = text.replace(/^﻿/, "");
  const primera = t.slice(0, t.indexOf("\n") === -1 ? t.length : t.indexOf("\n"));
  const comptes = [";", ",", "\t"].map((s) => [s, primera.split(s).length] as const).sort((a, b) => b[1] - a[1]);
  const sep = comptes[0][1] > 1 ? comptes[0][0] : ",";
  const files: string[][] = [];
  let fila: string[] = [];
  let camp = "";
  let cometes = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (cometes) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          camp += '"';
          i++;
        } else cometes = false;
      } else camp += ch;
      continue;
    }
    if (ch === '"' && camp === "") cometes = true;
    else if (ch === sep) {
      fila.push(camp);
      camp = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      fila.push(camp);
      camp = "";
      if (fila.some((c) => c.trim() !== "")) files.push(fila);
      fila = [];
    } else camp += ch;
  }
  fila.push(camp);
  if (fila.some((c) => c.trim() !== "")) files.push(fila);
  const [capcalera = [], ...resta] = files;
  return { capcalera: capcalera.map((c) => c.trim()), files: resta.slice(0, MAX_FILES_IMPORT) };
}

/** Camps reconeguts per tipus d'importació, amb àlies de capçalera (normalitzats). */
export const COLUMNES: Record<AtlesImportTipus, Record<string, string[]>> = {
  ESTATS: {
    ine: ["ine", "codi ine", "codi", "codi municipi", "idescat"],
    municipi: ["municipi", "nom", "nom municipi", "poblacio"],
    comarca: ["comarca"],
    ambit: ["ambit", "ambit id"],
    estat: ["estat", "estat implantacio", "implantacio"],
    motiu: ["motiu", "justificacio"],
    prioritat: ["prioritat"],
    etiquetes: ["etiquetes"],
    resum: ["resum", "notes", "observacions"],
  },
  RESULTATS: {
    ine: ["ine", "codi ine", "codi", "codi municipi", "idescat"],
    municipi: ["municipi", "nom", "nom municipi"],
    comarca: ["comarca"],
    vots: ["vots", "vots ac", "vots candidatura"],
    percentatge: ["percentatge", "%", "pct", "percentatge vots", "% vots"],
    regidors: ["regidors", "escons", "electes"],
    cens: ["cens", "electors", "cens electoral"],
    votants: ["votants", "participacio"],
    votsValids: ["vots valids", "valids"],
    posicio: ["posicio", "ordre"],
  },
  RECOMPTES: {
    ine: ["ine", "codi ine", "codi"],
    municipi: ["municipi", "nom"],
    comarca: ["comarca"],
    ambit: ["ambit", "ambit id"],
    tipus: ["tipus"],
    valor: ["valor", "total", "afiliats", "nombre"],
    data: ["data", "data recompte"],
    font: ["font"],
  },
  PERSONES: {
    nom: ["nom"],
    cognoms: ["cognoms", "cognom"],
    sexe: ["sexe", "genere"],
    telefon: ["telefon", "mobil", "tel"],
    email: ["email", "correu", "correu electronic", "e mail"],
    ine: ["ine", "codi ine"],
    municipi: ["municipi", "poblacio"],
    comarca: ["comarca"],
    afiliat: ["afiliat", "afiliada", "militant"],
    dataAfiliacio: ["data afiliacio", "data alta", "alta"],
    quotaAlDia: ["quota", "quota al dia"],
  },
  CANDIDATS: {
    ine: ["ine", "codi ine", "codi"],
    municipi: ["municipi"],
    comarca: ["comarca"],
    ordre: ["ordre", "num", "numero", "posicio"],
    suplent: ["suplent", "tipus", "titular suplent"],
    nom: ["nom"],
    cognoms: ["cognoms", "cognom"],
    sexe: ["sexe", "genere"],
    estat: ["estat"],
  },
  CARRECS: {
    ine: ["ine", "codi ine", "codi"],
    municipi: ["municipi"],
    comarca: ["comarca"],
    ambit: ["ambit", "ambit id"],
    organ: ["organ", "tipus organ", "comite"],
    carrec: ["carrec", "tipus carrec"],
    nom: ["nom"],
    cognoms: ["cognoms", "cognom"],
    sexe: ["sexe"],
    dataInici: ["data inici", "data", "inici"],
  },
  REGIDORS: {
    ine: ["ine", "codi ine", "codi"],
    municipi: ["municipi"],
    comarca: ["comarca"],
    nom: ["nom", "nom complet", "regidor", "regidora"],
    carrec: ["carrec", "rol"],
    govern: ["govern", "equip de govern"],
    mandat: ["mandat", "mandat num"],
  },
};

/** Columnes obligatòries per tipus (a més d'una forma d'identificar l'àmbit). */
export const OBLIGATORIES: Record<AtlesImportTipus, string[]> = {
  ESTATS: [],
  RESULTATS: ["vots"],
  RECOMPTES: ["valor"],
  PERSONES: ["nom"],
  CANDIDATS: ["ordre", "nom"],
  CARRECS: ["organ", "carrec"],
  REGIDORS: ["nom"],
};

/** Capçalera del fitxer → camp reconegut. */
export function mapaColumnes(tipus: AtlesImportTipus, capcalera: ReadonlyArray<string>): Record<string, string> {
  const out: Record<string, string> = {};
  const usats = new Set<string>();
  for (const h of capcalera) {
    const k = normalitza(h).replace(/[^a-z0-9% ]/g, " ").replace(/\s+/g, " ").trim();
    for (const [camp, alies] of Object.entries(COLUMNES[tipus])) {
      if (usats.has(camp)) continue;
      if (alies.includes(k) || k === camp.toLowerCase()) {
        out[h] = camp;
        usats.add(camp);
        break;
      }
    }
  }
  return out;
}

export type FilaImport = Record<string, string>;

/** Converteix les files en objectes amb els camps reconeguts. */
export function filesAObjectes(capcalera: ReadonlyArray<string>, files: ReadonlyArray<ReadonlyArray<string>>, mapa: Record<string, string>): FilaImport[] {
  return files.map((f) => {
    const o: FilaImport = {};
    capcalera.forEach((h, i) => {
      const camp = mapa[h];
      if (camp && f[i] !== undefined && String(f[i]).trim() !== "") o[camp] = String(f[i]).trim();
    });
    return o;
  });
}

export interface ResolucioAmbitImport {
  ambitId: string | null;
  ine: string | null;
  resolucio: string | null;
  candidats: Array<{ ine: string; nom: string }>;
  error: string | null;
}

/** Resol l'àmbit d'una fila: `ambit` (id) > `ine` > `municipi` (+ `comarca`). */
export function resolAmbitFila(
  f: FilaImport,
  idx: IndexNoms,
  opts: { ambitExisteix: (id: string) => boolean; comarcaCodi: (text: string) => string | null }
): ResolucioAmbitImport {
  if (f.ambit) return opts.ambitExisteix(f.ambit) ? { ambitId: f.ambit, ine: null, resolucio: "AMBIT", candidats: [], error: null } : { ambitId: null, ine: null, resolucio: null, candidats: [], error: `Àmbit desconegut: ${f.ambit}` };
  const codi = (f.ine ?? "").replace(/\D/g, "");
  if (codi) {
    const ine = codi.length === 4 ? `0${codi}` : codi;
    const r = resolNom(idx, ine);
    if (r.ine) return { ambitId: `M${r.ine}`, ine: r.ine, resolucio: "INE", candidats: [], error: null };
    if (!f.municipi) return { ambitId: null, ine: null, resolucio: null, candidats: [], error: `Codi INE desconegut: ${f.ine}` };
  }
  if (!f.municipi) return { ambitId: null, ine: null, resolucio: null, candidats: [], error: "Falta el municipi (codi INE o nom)" };
  const r = resolNom(idx, f.municipi, { comarca: f.comarca ? opts.comarcaCodi(f.comarca) : null });
  if (r.segur && r.ine) return { ambitId: `M${r.ine}`, ine: r.ine, resolucio: r.metode, candidats: [], error: null };
  return {
    ambitId: null,
    ine: null,
    resolucio: r.metode,
    candidats: r.candidats.map((c) => ({ ine: c.ine, nom: c.nom })),
    error: r.candidats.length ? `«${f.municipi}» no és segur: ${r.candidats.slice(0, 3).map((c) => `${c.nom} (${c.ine})`).join(", ")}?` : `Municipi desconegut: «${f.municipi}»`,
  };
}

// ─── Conversió de valors ─────────────────────────────────────────────────────

export function aNumero(v: string | undefined): number | null {
  if (v === undefined || v === "") return null;
  let s = v.replace(/\s|%/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function aBoolea(v: string | undefined): boolean | null {
  if (v === undefined || v === "") return null;
  const k = normalitza(v);
  if (["si", "s", "yes", "y", "true", "1", "x", "afiliat", "afiliada", "suplent", "govern"].includes(k)) return true;
  if (["no", "n", "false", "0", "titular"].includes(k)) return false;
  return null;
}

/** dd/mm/aaaa, aaaa-mm-dd o número de sèrie d'Excel → yyyy-mm-dd. */
export function aData(v: string | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  return null;
}

export function aSexe(v: string | undefined): "D" | "H" | "X" | null {
  if (!v) return null;
  const k = normalitza(v);
  if (["d", "dona", "f", "femeni", "m dona", "mujer", "w"].includes(k)) return "D";
  if (["h", "home", "m", "masculi", "hombre"].includes(k)) return "H";
  if (["x", "no binari", "altre", "nb"].includes(k)) return "X";
  return null;
}

export function aPrioritat(v: string | undefined): "ALTA" | "MITJANA" | "BAIXA" | null | undefined {
  if (v === undefined) return undefined;
  const k = normalitza(v);
  if (!k || k === "cap" || k === "-") return null;
  if (["alta", "a", "1", "estrategica"].includes(k)) return "ALTA";
  if (["mitjana", "b", "2", "mitja"].includes(k)) return "MITJANA";
  if (["baixa", "c", "3"].includes(k)) return "BAIXA";
  return undefined;
}

/** Busca una clau de catàleg pel valor (clau o nom normalitzat). */
export function resolCataleg<T extends { clau: string; nom: string }>(cataleg: ReadonlyArray<T>, v: string | undefined): T | null {
  if (!v) return null;
  const k = normalitza(v);
  return cataleg.find((c) => c.clau === v.trim().toUpperCase() || normalitza(c.clau.replace(/_/g, " ")) === k || normalitza(c.nom) === k) ?? null;
}

/** Plantilla (capçalera + fila d'exemple) per tipus. */
export const PLANTILLES: Record<AtlesImportTipus, { capcalera: string[]; exemple: string[] }> = {
  ESTATS: { capcalera: ["ine", "municipi", "estat", "motiu", "prioritat", "etiquetes", "resum"], exemple: ["08298", "Vic", "AGRUPACIO", "Acta del 12/3", "ALTA", "", "Comitè constituït"] },
  RESULTATS: { capcalera: ["ine", "municipi", "vots", "percentatge", "regidors", "cens", "votants", "vots valids", "posicio"], exemple: ["17147", "Ripoll", "1401", "30,8", "6", "7650", "4550", "4510", "1"] },
  RECOMPTES: { capcalera: ["ine", "municipi", "tipus", "valor", "data", "font"], exemple: ["08298", "Vic", "AFILIATS", "12", "2026-10-01", "Registre d'afiliació"] },
  PERSONES: { capcalera: ["nom", "cognoms", "sexe", "telefon", "email", "ine", "municipi", "afiliat", "data afiliacio", "quota al dia"], exemple: ["Maria", "Puig Soler", "D", "600000000", "maria@example.cat", "08298", "Vic", "sí", "2025-03-01", "sí"] },
  CANDIDATS: { capcalera: ["ine", "municipi", "ordre", "suplent", "nom", "cognoms", "sexe"], exemple: ["08298", "Vic", "1", "no", "Maria", "Puig Soler", "D"] },
  CARRECS: { capcalera: ["ine", "municipi", "organ", "carrec", "nom", "cognoms", "sexe", "data inici"], exemple: ["08298", "Vic", "COMITE_EXECUTIU_LOCAL", "PRESIDENT", "Joan", "Soler", "H", "2026-05-10"] },
  REGIDORS: { capcalera: ["ine", "municipi", "nom", "carrec", "govern", "mandat"], exemple: ["17147", "Ripoll", "Nom Cognoms", "REGIDOR", "no", "1"] },
};
