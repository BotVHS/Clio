/**
 * Dia D — assignacions: validació del destí i DTO (NOMÉS servidor).
 */

import type { DiaDAssignacio, DiaDCoordinacio, DiaDRolPersona, DiaDTipusEleccio, Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { codiMesa, elegibilitatInterventor, mascaraTelefon } from "./diad-core";
import { desxifra, iso } from "./diad";
import { etiquetaAmbit } from "./diad-territori";
import type { Assignacio, Coordinacio } from "./diad-contracte";

export const includeAssignacio = {
  persona: { select: { nom: true, municipiIne: true } },
  mesa: { select: { municipiIne: true, districte: true, seccio: true, mesa: true } },
  colegi: { select: { nom: true } },
} satisfies Prisma.DiaDAssignacioInclude;

type AssignacioAmb = DiaDAssignacio & {
  persona: { nom: string; municipiIne: string | null };
  mesa: { municipiIne: string; districte: string; seccio: string; mesa: string } | null;
  colegi: { nom: string } | null;
};

export function assignacioDTO(a: AssignacioAmb, tipus: DiaDTipusEleccio): Assignacio {
  const esInterventor = a.rol === "INTERVENTOR" || a.rol === "INTERVENTOR_SUPLENT";
  return {
    id: a.id,
    personaId: a.personaId,
    personaNom: a.persona.nom,
    rol: a.rol,
    mesaId: a.mesaId,
    mesaCodi: a.mesa ? codiMesa(a.mesa) : null,
    colegiId: a.colegiId,
    colegiNom: a.colegi?.nom ?? null,
    municipiIne: a.municipiIne ?? a.mesa?.municipiIne ?? null,
    torn: a.torn,
    estatAcreditacio: a.estatAcreditacio,
    acreditacioRef: a.acreditacioRef,
    acreditacioAt: iso(a.acreditacioAt),
    elegibilitat: esInterventor && a.mesa ? elegibilitatInterventor(tipus, a.persona.municipiIne, a.mesa.municipiIne) : null,
  };
}

export type DestiValid = { ok: true; colegiId: string | null; municipiIne: string | null } | { ok: false; error: string; code: string; status: number };

/**
 * Comprova que la mesa/col·legi existeixen a l'elecció i que no se superen els 2
 * interventors per mesa i candidatura (art. 78.1). Dedueix col·legi i municipi de la mesa.
 */
export async function validaDestiAssignacio(
  eleccioId: string,
  d: { rol: DiaDRolPersona; mesaId?: string | null; colegiId?: string | null; municipiIne?: string | null; personaId: string },
  excloureAssignacioId?: string
): Promise<DestiValid> {
  let colegiId = d.colegiId ?? null;
  let municipiIne = d.municipiIne ?? null;
  if (d.mesaId) {
    const m = await prisma.diaDMesa.findFirst({ where: { id: d.mesaId, eleccioId }, select: { colegiId: true, municipiIne: true } });
    if (!m) return { ok: false, error: "Mesa no trobada", code: "NOT_FOUND", status: 404 };
    colegiId = m.colegiId;
    municipiIne = m.municipiIne;
    if (d.rol === "INTERVENTOR" || d.rol === "INTERVENTOR_SUPLENT") {
      const altres = await prisma.diaDAssignacio.findMany({
        where: { mesaId: d.mesaId, rol: { in: ["INTERVENTOR", "INTERVENTOR_SUPLENT"] }, ...(excloureAssignacioId ? { NOT: { id: excloureAssignacioId } } : {}) },
        select: { personaId: true },
      });
      const persones = new Set(altres.map((a) => a.personaId));
      persones.add(d.personaId);
      if (persones.size > 2) return { ok: false, error: "Ja hi ha 2 interventors nomenats per a aquesta mesa (màxim legal, art. 78.1)", code: "MAXIM_INTERVENTORS", status: 409 };
    }
  } else if (colegiId) {
    const c = await prisma.diaDColegi.findFirst({ where: { id: colegiId, eleccioId }, select: { municipiIne: true } });
    if (!c) return { ok: false, error: "Col·legi no trobat", code: "NOT_FOUND", status: 404 };
    municipiIne = c.municipiIne;
  }
  return { ok: true, colegiId, municipiIne };
}

/** DTO d'una coordinació (telèfon emmascarat). */
export async function coordinacioDTO(
  c: DiaDCoordinacio & { persona: { nom: string; telefonXifrat: string | null } },
  colegis: Map<string, string>,
  carrega: Map<string, number>
): Promise<Coordinacio> {
  return {
    id: c.id,
    personaId: c.personaId,
    personaNom: c.persona.nom,
    telefonMascara: mascaraTelefon(desxifra(c.persona.telefonXifrat, "diad.telefon")),
    nivell: c.nivell,
    vegueriaCodi: c.vegueriaCodi,
    comarcaCodi: c.comarcaCodi,
    municipiIne: c.municipiIne,
    colegiId: c.colegiId,
    etiqueta: etiquetaAmbit(c, c.colegiId ? colegis.get(c.colegiId) : null),
    principal: c.principal,
    actiu: c.actiu,
    tornInici: iso(c.tornInici),
    tornFi: iso(c.tornFi),
    carrega: carrega.get(c.personaId) ?? 0,
  };
}
