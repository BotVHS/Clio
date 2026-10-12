/**
 * Agenda personal: totes les targetes que una persona té assignades als
 * taulers kanban de Clio (espais municipals, espais parlamentaris i Jovent).
 * NOMÉS servidor. L'agenda no té contingut propi: només recull el que hi ha a
 * la resta de mòduls, i només d'on la persona encara hi té accés.
 */

import { prisma } from "./prisma";
import { canMunicipi, getMunicipiAccess } from "./municipi-access";
import { getParlamentAccess, potParlament } from "./parlament-espai-access";
import { permisosTaulerJovent } from "./jovent-tauler-access";
import { clauTasca, type TascaPrioritat, type TascaTipus } from "./parlament-espai-tauler";

export type OrigenTasca = "MUNICIPI" | "PARLAMENT" | "JOVENT";

export interface TascaAgendaDTO {
  id: string;
  origen: OrigenTasca;
  /** Nom de l'espai o tauler ("Jovent" per al del Jovent) */
  tauler: string;
  /** Clau visible de la targeta (RIP-12, JOV-3...) */
  clau: string;
  titol: string;
  prioritat: TascaPrioritat;
  tipus: TascaTipus;
  /** Data límit (ISO) o null si no en té */
  dataLimit: string | null;
  completada: boolean;
  /** Estat (nom de la columna) */
  columna: string;
  sprint: string | null;
  /** Enllaç a la targeta oberta al seu tauler */
  href: string;
}

interface UsuariAgenda {
  id: string;
  role: string;
  municipiOnly?: boolean | null;
  mcpOnly?: boolean | null;
}

/** Targetes vives: no arxivades i al backlog o en un sprint obert. */
const VIVES = { arxivadaAt: null, OR: [{ sprintId: null }, { sprint: { estat: { not: "TANCAT" as const } } }] };

const SELECT = {
  id: true,
  numero: true,
  titol: true,
  prioritat: true,
  tipus: true,
  dataLimit: true,
  completadaAt: true,
  columna: { select: { nom: true, finalitza: true } },
  sprint: { select: { nom: true } },
} as const;

type Fila = {
  id: string;
  numero: number;
  titol: string;
  prioritat: TascaPrioritat;
  tipus: TascaTipus;
  dataLimit: Date | null;
  completadaAt: Date | null;
  columna: { nom: string; finalitza: boolean };
  sprint: { nom: string } | null;
};

function dto(t: Fila, origen: OrigenTasca, tauler: string, slug: string, base: string): TascaAgendaDTO {
  return {
    id: t.id,
    origen,
    tauler,
    clau: clauTasca(slug, t.numero),
    titol: t.titol,
    prioritat: t.prioritat,
    tipus: t.tipus,
    dataLimit: t.dataLimit ? t.dataLimit.toISOString() : null,
    completada: !!t.completadaAt || t.columna.finalitza,
    columna: t.columna.nom,
    sprint: t.sprint?.nom ?? null,
    href: `${base}/tauler?tasca=${encodeURIComponent(t.id)}`,
  };
}

/** Espais municipals on la persona és membre i pot veure el tauler. */
async function tasquesMunicipi(user: UsuariAgenda): Promise<TascaAgendaDTO[]> {
  const membres = await prisma.municipiMembre.findMany({
    where: { userId: user.id, espai: { actiu: true } },
    select: { espai: { select: { slug: true } } },
  });
  const espais: Array<{ id: string; slug: string; nom: string }> = [];
  for (const m of membres) {
    const access = await getMunicipiAccess({ id: user.id, role: user.role as never, municipiOnly: user.municipiOnly }, m.espai.slug);
    if (access && access.membre && canMunicipi(access, "tauler")) espais.push(access.espai);
  }
  if (!espais.length) return [];
  const rows = await prisma.municipiTasca.findMany({
    where: { espaiId: { in: espais.map((e) => e.id) }, assignats: { some: { userId: user.id } }, ...VIVES },
    select: { ...SELECT, espaiId: true },
  });
  const byId = new Map(espais.map((e) => [e.id, e]));
  return rows.map((t) => {
    const e = byId.get(t.espaiId)!;
    return dto(t, "MUNICIPI", e.nom, e.slug, `/municipi/${e.slug}`);
  });
}

/** Espais parlamentaris on la persona és membre i pot veure el tauler. */
async function tasquesParlament(user: UsuariAgenda): Promise<TascaAgendaDTO[]> {
  const membres = await prisma.parlamentMembre.findMany({
    where: { userId: user.id, espai: { actiu: true } },
    select: { espai: { select: { slug: true } } },
  });
  const espais: Array<{ id: string; slug: string; nom: string }> = [];
  for (const m of membres) {
    const access = await getParlamentAccess(
      { id: user.id, role: user.role as never, municipiOnly: user.municipiOnly, mcpOnly: user.mcpOnly },
      m.espai.slug
    );
    if (access && access.membre && potParlament(access, "tauler.veure")) espais.push(access.espai);
  }
  if (!espais.length) return [];
  const rows = await prisma.parlamentTasca.findMany({
    where: { espaiId: { in: espais.map((e) => e.id) }, assignats: { some: { userId: user.id } }, ...VIVES },
    select: { ...SELECT, espaiId: true },
  });
  const byId = new Map(espais.map((e) => [e.id, e]));
  return rows.map((t) => {
    const e = byId.get(t.espaiId)!;
    return dto(t, "PARLAMENT", e.nom, e.slug, `/parlament/${e.slug}`);
  });
}

/** Tauler del Jovent (si la persona hi té accés). */
async function tasquesJovent(user: UsuariAgenda): Promise<TascaAgendaDTO[]> {
  if (!(await permisosTaulerJovent(user)).veure) return [];
  const rows = await prisma.joventTasca.findMany({
    where: { assignats: { some: { userId: user.id } }, ...VIVES },
    select: SELECT,
  });
  return rows.map((t) => dto(t, "JOVENT", "Jovent", "jovent", "/jovent"));
}

/**
 * Totes les targetes assignades a la persona, ordenades per data límit (les
 * que no en tenen, al final). Un tauler que falla no fa caure els altres.
 */
export async function tasquesAgenda(user: UsuariAgenda): Promise<{ tasques: TascaAgendaDTO[]; errors: OrigenTasca[] }> {
  const fonts: Array<[OrigenTasca, Promise<TascaAgendaDTO[]>]> = [
    ["MUNICIPI", tasquesMunicipi(user)],
    ["PARLAMENT", tasquesParlament(user)],
    ["JOVENT", tasquesJovent(user)],
  ];
  const resultats = await Promise.allSettled(fonts.map(([, p]) => p));
  const tasques: TascaAgendaDTO[] = [];
  const errors: OrigenTasca[] = [];
  resultats.forEach((r, i) => {
    if (r.status === "fulfilled") tasques.push(...r.value);
    else errors.push(fonts[i][0]);
  });
  tasques.sort((a, b) => {
    if (a.dataLimit && b.dataLimit) return a.dataLimit.localeCompare(b.dataLimit) || a.titol.localeCompare(b.titol);
    if (a.dataLimit) return -1;
    if (b.dataLimit) return 1;
    return a.titol.localeCompare(b.titol);
  });
  return { tasques, errors };
}
