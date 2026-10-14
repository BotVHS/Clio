/**
 * Pla C (sense dades mòbils): missatge curt amb les xifres de l'acta per enviar per SMS o
 * WhatsApp al coordinador. El format és el que interpreta `parseMissatgeCurt` (lib/diad-core.ts)
 * al war room:  "M 08-019-01-001-A E:612 V:431 N:11 B:12 AC:74 PSC:120"
 * PUR.
 */

export interface XifresMissatge {
  electors?: number | null;
  votants: number | null;
  nuls: number | null;
  blanc: number | null;
  linies: { sigles: string; vots: number | null }[];
}

const RESERVADES = new Set(["V", "VOT", "N", "NUL", "B", "BL", "E", "C", "CENS", "VAL", "M", "ACTA", "R", "MESA"]);

/** Sigles aptes per al missatge: sense espais ni xifres (el parser les confondria amb el valor). */
export function siglesCurtes(sigles: string): string {
  let s = sigles
    .normalize("NFC")
    .replace(/[^A-Za-zÀ-ÿ·.'-]/g, "")
    .replace(/^[-.']+/, "");
  if (!s) s = "X";
  if (RESERVADES.has(s.toUpperCase())) s = `${s}.`;
  return s;
}

/** Construeix el missatge. Les xifres buides s'ometen (el war room veurà què hi falta). */
export function missatgeCurt(codiMesa: string, x: XifresMissatge): string {
  const parts: string[] = ["M", codiMesa];
  const add = (clau: string, v: number | null | undefined) => {
    if (v != null && Number.isFinite(v)) parts.push(`${clau}:${Math.trunc(v)}`);
  };
  add("E", x.electors);
  add("V", x.votants);
  add("N", x.nuls);
  add("B", x.blanc);
  const usades = new Set<string>();
  for (const l of x.linies) {
    let s = siglesCurtes(l.sigles);
    while (usades.has(s.toUpperCase())) s = `${s}.`;
    usades.add(s.toUpperCase());
    add(s, l.vots);
  }
  return parts.join(" ");
}
