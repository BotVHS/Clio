/**
 * Dia D — missatges de difusió (avisos de la coordinació als interventors). NOMÉS servidor.
 * Comunicació interna i operativa: mai missatges de campanya (N-03, N-13).
 */

import type { DiaDMissatge, DiaDNivellAmbit, DiaDRolPersona } from "@prisma/client";
import { prisma } from "./prisma";
import { dinsAmbit, type Ambit } from "./diad-core";
import type { AvisCamp, MissatgeDifusio } from "./diad-contracte";

export interface DestiMissatge {
  destiNivell?: DiaDNivellAmbit | null;
  destiRef?: string | null;
  destiRol?: DiaDRolPersona | null;
}

export function ambitDesti(d: DestiMissatge): Ambit | null {
  if (!d.destiNivell) return null;
  switch (d.destiNivell) {
    case "NACIONAL":
      return { nivell: "NACIONAL" };
    case "VEGUERIA":
      return { nivell: "VEGUERIA", vegueriaCodi: d.destiRef };
    case "COMARCA":
      return { nivell: "COMARCA", comarcaCodi: d.destiRef };
    case "MUNICIPI":
      return { nivell: "MUNICIPI", municipiIne: d.destiRef };
    case "COLEGI":
      return { nivell: "COLEGI", colegiId: d.destiRef };
  }
}

interface PersonaUbicada {
  id: string;
  rolPrincipal: DiaDRolPersona;
  rols: DiaDRolPersona[];
  ubicacions: { colegiId: string | null; municipiIne: string | null; comarcaCodi: string | null; vegueriaCodi: string | null }[];
}

/** Persones actives d'una elecció amb les ubicacions de les seves assignacions i coordinacions. */
export async function personesUbicades(eleccioId: string): Promise<PersonaUbicada[]> {
  const persones = await prisma.diaDPersona.findMany({
    where: { eleccioId, actiu: true },
    select: {
      id: true,
      rolPrincipal: true,
      assignacions: { select: { rol: true, mesa: { select: { colegiId: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true } }, colegi: { select: { id: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true } }, municipiIne: true } },
      coordinacions: { where: { actiu: true }, select: { nivell: true, colegiId: true, municipiIne: true, comarcaCodi: true, vegueriaCodi: true } },
    },
  });
  return persones.map((p) => ({
    id: p.id,
    rolPrincipal: p.rolPrincipal,
    rols: [p.rolPrincipal, ...p.assignacions.map((a) => a.rol), ...(p.coordinacions.length ? (["COORDINADOR"] as DiaDRolPersona[]) : [])],
    ubicacions: [
      ...p.assignacions.map((a) =>
        a.mesa
          ? { colegiId: a.mesa.colegiId, municipiIne: a.mesa.municipiIne, comarcaCodi: a.mesa.comarcaCodi, vegueriaCodi: a.mesa.vegueriaCodi }
          : a.colegi
            ? { colegiId: a.colegi.id, municipiIne: a.colegi.municipiIne, comarcaCodi: a.colegi.comarcaCodi, vegueriaCodi: a.colegi.vegueriaCodi }
            : { colegiId: null, municipiIne: a.municipiIne, comarcaCodi: null, vegueriaCodi: null }
      ),
      ...p.coordinacions.map((c) => ({ colegiId: c.colegiId, municipiIne: c.municipiIne, comarcaCodi: c.comarcaCodi, vegueriaCodi: c.vegueriaCodi })),
    ],
  }));
}

/** Pura: la persona és destinatària del missatge? */
export function esDestinatari(p: PersonaUbicada, d: DestiMissatge): boolean {
  if (d.destiRol && !p.rols.includes(d.destiRol)) return false;
  const a = ambitDesti(d);
  if (!a || a.nivell === "NACIONAL") return true;
  return p.ubicacions.some((u) => dinsAmbit(a, u));
}

export async function destinataris(eleccioId: string, d: DestiMissatge): Promise<string[]> {
  return (await personesUbicades(eleccioId)).filter((p) => esDestinatari(p, d)).map((p) => p.id);
}

export async function missatgeDTO(m: DiaDMissatge, nDestinataris: number): Promise<MissatgeDifusio> {
  const [llegits, confirmats] = await Promise.all([
    prisma.diaDMissatgeLectura.count({ where: { missatgeId: m.id, llegitAt: { not: null } } }),
    prisma.diaDMissatgeLectura.count({ where: { missatgeId: m.id, confirmatAt: { not: null } } }),
  ]);
  let autor: string | null = null;
  if (m.autorPersonaId) autor = (await prisma.diaDPersona.findUnique({ where: { id: m.autorPersonaId }, select: { nom: true } }))?.nom ?? null;
  else if (m.autorUserId) autor = (await prisma.user.findUnique({ where: { id: m.autorUserId }, select: { name: true } }))?.name ?? null;
  return {
    id: m.id,
    tipus: m.tipus,
    text: m.text,
    destiNivell: m.destiNivell,
    destiRef: m.destiRef,
    destiRol: m.destiRol,
    requereixConfirmacio: m.requereixConfirmacio,
    createdAt: m.createdAt.toISOString(),
    autor,
    estadistica: { destinataris: nDestinataris, llegits, confirmats },
  };
}

/** Avisos que ha de veure una persona (els 50 darrers), amb l'estat de lectura. */
export async function avisosPersona(eleccioId: string, personaId: string): Promise<AvisCamp[]> {
  const [missatges, persona] = await Promise.all([
    prisma.diaDMissatge.findMany({ where: { eleccioId }, orderBy: { createdAt: "desc" }, take: 200, include: { lectures: { where: { personaId } } } }),
    personesUbicades(eleccioId).then((ps) => ps.find((p) => p.id === personaId) ?? null),
  ]);
  if (!persona) return [];
  return missatges
    .filter((m) => esDestinatari(persona, m))
    .slice(0, 50)
    .map((m) => ({
      id: m.id,
      tipus: m.tipus,
      text: m.text,
      createdAt: m.createdAt.toISOString(),
      requereixConfirmacio: m.requereixConfirmacio,
      llegitAt: m.lectures[0]?.llegitAt?.toISOString() ?? null,
      confirmatAt: m.lectures[0]?.confirmatAt?.toISOString() ?? null,
    }));
}
