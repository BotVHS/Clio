/**
 * Dia D — importacions: reconeixement de columnes i validació de files. PUR.
 * Testejat a __tests__/diad-import.test.ts.
 *
 * - Meses i col·legis: provincia, municipi_ine, municipi, districte, seccio, mesa, electors,
 *   colegi, adreca (o una sola columna `codi_mesa` PP-MMM-DD-SSS-L).
 * - Persones: nom, dni, telefon, email, rol, municipi_ine (cens), colegi, mesa (codi), torn.
 * - Resultats per mesa: codi de mesa (o parts), electors, votants, nuls, blanc i una columna
 *   per candidatura (sigles).
 * Mai s'importen dades de votants ni del cens (A-funcional §7.4).
 */

import type { DiaDRolPersona, DiaDTorn } from "@prisma/client";
import { matchCandidatura, normalitzaCodiMesa, normalitzaDocument, normalitzaIne, normalitzaTelefon, normalitzaText, validaDniNie, type CandidaturaRef, type CodiMesa } from "./diad-core";

export const MAX_FILES_IMPORT = 20_000;

export type Fila = Record<string, unknown>;

export interface ErrorFila {
  fila: number;
  missatge: string;
}

/**
 * Si el fitxer és de text (CSV/TSV, no un XLSX/XLS binari), el descodifica: UTF-8 (amb BOM o
 * sense) i, si no és UTF-8 vàlid, Windows-1252 (exportacions d'Excel en castellà/català).
 * SheetJS llegeix els bytes d'un CSV sense BOM com a Latin-1 i convertia «col·legi» en
 * «colÂ·legi» i «Aragó» en «AragÃ³» (i la columna del col·legi deixava de reconèixer-se).
 * Retorna null si és un fitxer binari (ZIP/OLE) que SheetJS ha de llegir tal qual.
 */
export function textCsv(bytes: Uint8Array): string | null {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if (zip || ole) return null;
  const mostra = bytes.subarray(0, 4096);
  if (mostra.includes(0)) return null;
  let cos = bytes;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) cos = bytes.subarray(3);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(cos);
  } catch {
    return new TextDecoder("windows-1252").decode(cos);
  }
}

/** Normalitza una capçalera: minúscules, sense accents ni signes ("Municipi INE" → "municipi_ine"). */
export function normalitzaCapcalera(h: string): string {
  return h
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/·/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Assigna cada camp a una capçalera del fitxer segons els patrons (sobre la capçalera normalitzada). */
export function mapejaColumnes<K extends string>(capcaleres: string[], patrons: Record<K, RegExp[]>): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {};
  const usades = new Set<string>();
  for (const camp of Object.keys(patrons) as K[]) {
    const trobada = capcaleres.find((h) => !usades.has(h) && patrons[camp].some((p) => p.test(normalitzaCapcalera(h))));
    if (trobada) {
      out[camp] = trobada;
      usades.add(trobada);
    }
  }
  return out;
}

/** Capçaleres del fitxer: unió de les claus de totes les files (en ordre d'aparició). */
export function capcaleresDe(files: Fila[]): string[] {
  const out = new Set<string>();
  for (const f of files) for (const k of Object.keys(f)) out.add(k);
  return Array.from(out);
}

function text(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

function enter(v: unknown): number | null {
  const t = text(v).replace(/[.\s]/g, "");
  if (!t) return null;
  return /^\d{1,8}$/.test(t) ? Number(t) : NaN;
}

// ═══════════════════════════════════════════════════════════════════════════
// Meses
// ═══════════════════════════════════════════════════════════════════════════

export const PATRONS_MESES = {
  codi: [/^codi(_de)?_mesa$/, /^mesa_codi$/, /^codigo(_de)?_mesa$/, /^codi$/],
  provincia: [/^prov(incia)?$/, /^cod(i)?_prov(incia)?$/],
  municipiIne: [/^municipi_ine$/, /^ine$/, /^codi_ine$/, /^cod(i)?_municipi$/, /^codigo_municipio$/, /^ine_municipi$/],
  municipi: [/^municipi$/, /^municipio$/, /^nom_municipi$/, /^poblacio$/],
  districte: [/^districte$/, /^distrito$/, /^dist$/],
  seccio: [/^seccio$/, /^seccion$/, /^secc?$/],
  mesa: [/^mesa$/, /^lletra$/, /^letra$/],
  electors: [/^electors$/, /^electores$/, /^cens$/, /^censo$/, /^electors_censats$/],
  colegi: [/^colegi$/, /^col_legi$/, /^collegi$/, /^colegio$/, /^local$/, /^col_legi_electoral$/, /^colegio_electoral$/],
  adreca: [/^adreca$/, /^direccion$/, /^adreca_local$/, /^domicili$/],
  prioritaria: [/^prioritaria$/, /^prioritat$/, /^critica$/],
} satisfies Record<string, RegExp[]>;

export interface FilaMesa extends CodiMesa {
  fila: number;
  municipiNom: string | null;
  electors: number | null;
  colegi: string | null;
  adreca: string | null;
  prioritaria: boolean;
}

export interface ResultatParse<T> {
  valides: T[];
  errors: ErrorFila[];
  avisos: ErrorFila[];
  columnes: Record<string, string>;
}

const SI = /^(1|si|sí|s|x|true|yes|y)$/i;

/** Interpreta les files d'un fitxer de meses (la fila 1 del full és la capçalera: fila de dades = índex + 2). */
export function parseFilesMeses(files: Fila[]): ResultatParse<FilaMesa> {
  const capcaleres = capcaleresDe(files);
  const col = mapejaColumnes(capcaleres, PATRONS_MESES);
  const errors: ErrorFila[] = [];
  const avisos: ErrorFila[] = [];
  const valides: FilaMesa[] = [];
  const vistes = new Set<string>();
  // Una columna «mesa» amb el codi complet fa de codi
  if (!col.codi && col.mesa && !col.municipiIne && files.some((f) => normalitzaCodiMesa(text(f[col.mesa!])))) {
    col.codi = col.mesa;
    delete col.mesa;
  }
  if (!col.codi && !(col.municipiIne && col.districte && col.seccio && col.mesa)) {
    errors.push({ fila: 1, missatge: "Falten columnes: cal «codi_mesa» o bé «municipi_ine», «districte», «seccio» i «mesa»" });
    return { valides, errors, avisos, columnes: col as Record<string, string> };
  }
  files.forEach((f, i) => {
    const fila = i + 2;
    let codi: CodiMesa | null = null;
    if (col.codi && text(f[col.codi])) codi = normalitzaCodiMesa(text(f[col.codi]));
    if (!codi && col.municipiIne) {
      const ine = normalitzaIne(text(f[col.municipiIne]).length <= 3 && col.provincia ? `${text(f[col.provincia]).padStart(2, "0")}${text(f[col.municipiIne]).padStart(3, "0")}` : text(f[col.municipiIne]));
      if (ine && col.districte && col.seccio && col.mesa) codi = normalitzaCodiMesa(`${ine} ${text(f[col.districte])} ${text(f[col.seccio])} ${text(f[col.mesa]) || "U"}`);
    }
    if (!codi) {
      if (Object.values(f).every((v) => !text(v))) return;
      errors.push({ fila, missatge: "Codi de mesa invàlid o incomplet" });
      return;
    }
    if (vistes.has(codi.codi)) {
      avisos.push({ fila, missatge: `Mesa ${codi.codi} repetida: s'ignora` });
      return;
    }
    vistes.add(codi.codi);
    const electors = col.electors ? enter(f[col.electors]) : null;
    if (Number.isNaN(electors)) {
      errors.push({ fila, missatge: "Electors no numèric" });
      return;
    }
    valides.push({
      ...codi,
      fila,
      municipiNom: col.municipi ? text(f[col.municipi]) || null : null,
      electors,
      colegi: col.colegi ? text(f[col.colegi]).slice(0, 200) || null : null,
      adreca: col.adreca ? text(f[col.adreca]).slice(0, 300) || null : null,
      prioritaria: col.prioritaria ? SI.test(text(f[col.prioritaria])) : false,
    });
    if (col.colegi && !text(f[col.colegi])) avisos.push({ fila, missatge: "Mesa sense col·legi" });
  });
  return { valides, errors, avisos, columnes: col as Record<string, string> };
}

// ═══════════════════════════════════════════════════════════════════════════
// Persones
// ═══════════════════════════════════════════════════════════════════════════

export const PATRONS_PERSONES = {
  nom: [/^nom$/, /^nombre$/, /^nom_i_cognoms$/, /^nom_complet$/, /^name$/, /^cognoms_i_nom$/],
  dni: [/^dni$/, /^nif$/, /^nie$/, /^dni_nie$/, /^document$/, /^document_identitat$/],
  telefon: [/^telefon$/, /^telefono$/, /^tel$/, /^mobil$/, /^movil$/, /^phone$/],
  email: [/^email$/, /^correu$/, /^e_mail$/, /^correu_electronic$/, /^mail$/],
  rol: [/^rol$/, /^funcio$/, /^funcion$/, /^tipus$/],
  municipiIne: [/^municipi_ine$/, /^ine$/, /^municipi_cens$/, /^ine_cens$/, /^municipi_inscripcio$/],
  colegi: [/^colegi$/, /^col_legi$/, /^collegi$/, /^colegio$/, /^local$/],
  mesa: [/^mesa$/, /^codi_mesa$/, /^codigo_mesa$/],
  torn: [/^torn$/, /^turno$/],
} satisfies Record<string, RegExp[]>;

export interface FilaPersona {
  fila: number;
  nom: string;
  dni: string | null;
  telefon: string | null;
  email: string | null;
  rol: DiaDRolPersona;
  municipiIne: string | null;
  colegi: string | null;
  mesa: CodiMesa | null;
  torn: DiaDTorn;
}

export function interpretaRol(v: string): DiaDRolPersona | null {
  const t = normalitzaText(v);
  if (!t) return null;
  if (/SUPLENT|SUPLENTE/.test(t)) return "INTERVENTOR_SUPLENT";
  if (/^INTERVENTOR|^INTERV/.test(t)) return "INTERVENTOR";
  if (/^APODERA/.test(t)) return "APODERAT";
  if (/^COORD|^CAP\b|^RESPONSABLE/.test(t)) return "COORDINADOR";
  return null;
}

export function interpretaTorn(v: string): DiaDTorn | null {
  const t = normalitzaText(v);
  if (!t || /COMPLET|TOT|JORNADA/.test(t)) return "COMPLET";
  if (/MATI|MANANA|MATINS/.test(t)) return "MATI";
  if (/TARDA/.test(t)) return "TARDA";
  if (/ESCRUT/.test(t)) return "ESCRUTINI";
  return null;
}

export function parseFilesPersones(files: Fila[]): ResultatParse<FilaPersona> {
  const capcaleres = capcaleresDe(files);
  const col = mapejaColumnes(capcaleres, PATRONS_PERSONES);
  const errors: ErrorFila[] = [];
  const avisos: ErrorFila[] = [];
  const valides: FilaPersona[] = [];
  if (!col.nom) {
    errors.push({ fila: 1, missatge: "Falta la columna «nom»" });
    return { valides, errors, avisos, columnes: col as Record<string, string> };
  }
  const dnis = new Set<string>();
  files.forEach((f, i) => {
    const fila = i + 2;
    const nom = text(f[col.nom!]).replace(/\s+/g, " ").slice(0, 160);
    if (!nom) {
      if (Object.values(f).some((v) => text(v))) errors.push({ fila, missatge: "Falta el nom" });
      return;
    }
    const dni: string | null = col.dni ? normalitzaDocument(text(f[col.dni])) || null : null;
    if (dni && !validaDniNie(dni)) {
      errors.push({ fila, missatge: "DNI/NIE invàlid" });
      return;
    }
    if (dni && dnis.has(dni)) {
      avisos.push({ fila, missatge: "DNI repetit al fitxer: s'ignora la fila" });
      return;
    }
    if (dni) dnis.add(dni);
    let telefon: string | null = null;
    if (col.telefon && text(f[col.telefon])) {
      telefon = normalitzaTelefon(text(f[col.telefon]));
      if (!telefon) avisos.push({ fila, missatge: "Telèfon invàlid: no s'importa" });
    }
    const email = col.email ? text(f[col.email]).toLowerCase() || null : null;
    const rolText = col.rol ? text(f[col.rol]) : "";
    const rol = rolText ? interpretaRol(rolText) : "INTERVENTOR";
    if (!rol) {
      errors.push({ fila, missatge: `Rol desconegut: «${rolText}»` });
      return;
    }
    const torn = col.torn ? interpretaTorn(text(f[col.torn])) : "COMPLET";
    if (!torn) {
      errors.push({ fila, missatge: "Torn desconegut" });
      return;
    }
    const ineText = col.municipiIne ? text(f[col.municipiIne]) : "";
    const municipiIne = ineText ? normalitzaIne(ineText) : null;
    if (ineText && !municipiIne) avisos.push({ fila, missatge: "INE del municipi de cens invàlid: no s'importa" });
    const mesaText = col.mesa ? text(f[col.mesa]) : "";
    const mesa = mesaText ? normalitzaCodiMesa(mesaText) : null;
    if (mesaText && !mesa) {
      errors.push({ fila, missatge: `Codi de mesa invàlid: «${mesaText}»` });
      return;
    }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) avisos.push({ fila, missatge: "Correu invàlid: no s'importa" });
    valides.push({
      fila,
      nom,
      dni,
      telefon,
      email: email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : null,
      rol,
      municipiIne,
      colegi: col.colegi ? text(f[col.colegi]) || null : null,
      mesa,
      torn,
    });
  });
  return { valides, errors, avisos, columnes: col as Record<string, string> };
}

// ═══════════════════════════════════════════════════════════════════════════
// Resultats (provisionals / oficials)
// ═══════════════════════════════════════════════════════════════════════════

export const PATRONS_RESULTATS = {
  codi: PATRONS_MESES.codi,
  municipiIne: PATRONS_MESES.municipiIne,
  districte: PATRONS_MESES.districte,
  seccio: PATRONS_MESES.seccio,
  mesa: PATRONS_MESES.mesa,
  electors: [/^electors$/, /^electores$/, /^cens$/, /^censo$/],
  votants: [/^votants$/, /^votantes$/, /^vots_emesos$/, /^votos_emitidos$/],
  nuls: [/^nuls$/, /^nulos$/, /^vots_nuls$/, /^votos_nulos$/],
  blanc: [/^blancs?$/, /^en_blanco$/, /^vots_en_blanc$/, /^votos_en_blanco$/, /^blanco$/],
  valids: [/^valids$/, /^validos$/, /^vots_valids$/, /^votos_validos$/],
} satisfies Record<string, RegExp[]>;

export interface FilaResultat {
  fila: number;
  mesa: CodiMesa;
  electors: number | null;
  votants: number;
  nuls: number;
  blanc: number;
  valids: number | null;
  linies: { candidaturaId: string; vots: number }[];
}

/** Columnes de candidatura: les no reconegudes com a camp i que coincideixen amb una candidatura. */
export function columnesCandidatura(capcaleres: string[], usades: Set<string>, candidatures: readonly CandidaturaRef[]) {
  const out: { capcalera: string; candidaturaId: string }[] = [];
  const noReconegudes: string[] = [];
  for (const h of capcaleres) {
    if (usades.has(h)) continue;
    const c = matchCandidatura(h, candidatures);
    if (c) out.push({ capcalera: h, candidaturaId: c.id });
    else noReconegudes.push(h);
  }
  return { out, noReconegudes };
}

export function parseFilesResultats(files: Fila[], candidatures: readonly CandidaturaRef[]): ResultatParse<FilaResultat> & { candidatures: Record<string, string>; noReconegudes: string[] } {
  const capcaleres = capcaleresDe(files);
  const col = mapejaColumnes(capcaleres, PATRONS_RESULTATS);
  const errors: ErrorFila[] = [];
  const avisos: ErrorFila[] = [];
  const valides: FilaResultat[] = [];
  const usades = new Set(Object.values(col) as string[]);
  const { out: cols, noReconegudes } = columnesCandidatura(capcaleres, usades, candidatures);
  const base = { columnes: col as Record<string, string>, candidatures: Object.fromEntries(cols.map((c) => [c.capcalera, c.candidaturaId])), noReconegudes };
  if (!col.votants || !col.nuls || !col.blanc) {
    errors.push({ fila: 1, missatge: "Falten columnes obligatòries: votants, nuls i blanc" });
    return { valides, errors, avisos, ...base };
  }
  if (!cols.length) errors.push({ fila: 1, missatge: "No s'ha reconegut cap columna de candidatura (cal que la capçalera siguin les sigles)" });
  if (noReconegudes.length) avisos.push({ fila: 1, missatge: `Columnes no reconegudes (s'ignoren): ${noReconegudes.join(", ")}` });
  files.forEach((f, i) => {
    const fila = i + 2;
    let mesa: CodiMesa | null = col.codi ? normalitzaCodiMesa(text(f[col.codi])) : null;
    // Una columna «mesa» amb el codi complet (sense columnes de municipi/secció)
    if (!mesa && !col.codi && col.mesa && !col.municipiIne) mesa = normalitzaCodiMesa(text(f[col.mesa]));
    if (!mesa && col.municipiIne && col.districte && col.seccio) mesa = normalitzaCodiMesa(`${normalitzaIne(text(f[col.municipiIne])) ?? ""} ${text(f[col.districte])} ${text(f[col.seccio])} ${col.mesa ? text(f[col.mesa]) || "U" : "U"}`);
    if (!mesa) {
      if (Object.values(f).some((v) => text(v))) errors.push({ fila, missatge: "Codi de mesa invàlid" });
      return;
    }
    const votants = enter(f[col.votants!]);
    const nuls = enter(f[col.nuls!]);
    const blanc = enter(f[col.blanc!]);
    const electors = col.electors ? enter(f[col.electors]) : null;
    const valids = col.valids ? enter(f[col.valids]) : null;
    const nums = [votants, nuls, blanc, electors, valids];
    if (votants == null || nuls == null || blanc == null || nums.some((n) => Number.isNaN(n))) {
      errors.push({ fila, missatge: "Xifres buides o no numèriques" });
      return;
    }
    const linies: { candidaturaId: string; vots: number }[] = [];
    for (const c of cols) {
      const v = enter(f[c.capcalera]);
      if (Number.isNaN(v)) {
        errors.push({ fila, missatge: `Vots no numèrics a ${c.capcalera}` });
        return;
      }
      linies.push({ candidaturaId: c.candidaturaId, vots: v ?? 0 });
    }
    valides.push({ fila, mesa, electors, votants, nuls, blanc, valids, linies });
  });
  return { valides, errors, avisos, ...base };
}
