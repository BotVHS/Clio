/**
 * Normalització dels càrrecs de datoscif (funcions pures). `vinculaciones` els
 * dona abreujats («Cons.Del.Sol», «ADM.UNICO», «APODERAD.SOL») i `cargos`, sencers
 * («Consejero Delegado Solidario»): els unifiquem perquè un mateix càrrec no
 * aparegui dues vegades i els classifiquem per pes de control.
 */

import { normalitza } from "./noms";

export type CategoriaCarrec = "ADMINISTRACIO" | "DIRECCIO" | "APODERAT" | "AUDITOR" | "LIQUIDACIO" | "SOCI" | "ALTRE";

const ABREUJATS: [RegExp, string][] = [
  [/^adm\.?\s*unic|^administrador unic/, "Administrador Único"],
  [/^adm\.?\s*solid|^administrador solid/, "Administrador Solidario"],
  [/^adm\.?\s*manc|^administrador manc/, "Administrador Mancomunado"],
  [/^adm\.?\s*conjunt/, "Administrador Conjunto"],
  [/^adm\.?\s*concurs|^administrador concursal/, "Administrador Concursal"],
  [/^rep\.?\s*adm\.?\s*conc/, "Representante Administrador Concursal"],
  [/^administr\.?$|^administrador$/, "Administrador"],
  [/^co\.?\s*de\.?\s*ma\.?\s*so|^cons\s*del\s*m\s*s$/, "Consejero Delegado Mancomunado y Solidario"],
  [/^cons\.?\s*del\.?\s*sol|^consej\.?\s*del\.?\s*solid|^consejero delegado solid/, "Consejero Delegado Solidario"],
  [/^cons\.?\s*del\.?\s*man|^consejero delegado manc/, "Consejero Delegado Mancomunado"],
  [/^cons\.?\s*deleg|^con\.?\s*delegado|^consej\.?\s*del\.?$|^consejero delegado$/, "Consejero Delegado"],
  [/^consej|^consejero$/, "Consejero"],
  [/^vocal/, "Vocal"],
  [/^vicepres|^vice\s*pres/, "Vicepresidente"],
  [/^presid/, "Presidente"],
  [/^v\.?\s*secr.*no\s*cons|^vsecrnoconsj/, "Vicesecretario No Consejero"],
  [/^vicesecr/, "Vicesecretario"],
  [/^secr.*no\s*cons|^secrenoconsj/, "Secretario No Consejero"],
  [/^secret/, "Secretario"],
  [/^m(b)?ro\.?\s*com(s)?\.?\s*eje|^miembro comision ejecutiva/, "Miembro Comisión Ejecutiva"],
  [/^d(i)?tor\.?\s*gen(eral)?\.?\s*adm/, "Director General Adjunto"],
  [/^d(i)?tor\.?\s*gen|^director general/, "Director General"],
  [/^apod\s*sol\s*man|^apo\.?\s*man\.?\s*soli/, "Apoderado Mancomunado y Solidario"],
  [/^apoderad\.?\s*sol|^apo\.?\s*sol|^apoderado solid/, "Apoderado Solidario"],
  [/^apod\.?\s*mancom|^apo\.?\s*manc|^apoderado manc/, "Apoderado Mancomunado"],
  [/^apod|^apo\.?$/, "Apoderado"],
  [/^aud(it|t)?\.?\s*c(uen)?t(a)?s?\.?\s*con|^aud\.?\s*c\.?\s*con/, "Auditor de Cuentas Consolidadas"],
  [/^audit\.?\s*indiv/, "Auditor Individual"],
  [/^audit\.?\s*cuent|^auditor/, "Auditor"],
  [/^liqui\s*soli|^liquidador solid/, "Liquidador Solidario"],
  [/^liquid/, "Liquidador"],
  [/^repr?\.?\s*143|^representan/, "Representante"],
  [/^socio\s*unic/, "Socio Único"],
];

/** Nom complet i normalitzat d'un càrrec abreujat */
export function normalitzaCarrec(c: string): string {
  const n = normalitza(c.replace(/\*+/g, ""));
  if (!n) return "Càrrec";
  for (const [re, nom] of ABREUJATS) if (re.test(n)) return nom;
  // Desconegut: capitalitza
  return c.trim().toLowerCase().replace(/(^|\s)\p{L}/gu, (m) => m.toUpperCase());
}

export function categoriaCarrec(c: string): CategoriaCarrec {
  const n = normalitzaCarrec(c);
  if (/^Administrador Concursal|^Representante Administrador Concursal|^Liquidador/.test(n)) return "LIQUIDACIO";
  if (/^Administrador|^Consejero|^Presidente|^Vicepresidente|^Vocal|^Secretario$|^Vicesecretario$/.test(n)) return "ADMINISTRACIO";
  if (/^Director|^Miembro Comisión|^Secretario No|^Vicesecretario No/.test(n)) return "DIRECCIO";
  if (/^Apoderado|^Representante/.test(n)) return "APODERAT";
  if (/^Auditor/.test(n)) return "AUDITOR";
  if (/^Socio/.test(n)) return "SOCI";
  return "ALTRE";
}

/** Pes del càrrec per a la importància d'un vincle (control real sobre l'empresa) */
export function pesCarrec(c: string): number {
  const n = normalitzaCarrec(c);
  if (/^Administrador (Único|Solidario)|^Consejero Delegado|^Presidente|^Socio Único/.test(n)) return 3;
  if (/^Administrador|^Consejero|^Vicepresidente|^Director General|^Liquidador/.test(n)) return 2;
  if (/^Apoderado|^Secretario|^Vicesecretario|^Vocal|^Miembro/.test(n)) return 1;
  return 0.5;
}

/** «08/01/2025» → «2025-01-08»; ja ISO → igual; altrament null */
export function dataIso(d: string | null | undefined): string | null {
  if (!d) return null;
  const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null;
}
