/**
 * Dia D — qui fa la petició a les rutes de camp i coordinació (/api/public/dia-d/*).
 * NOMÉS servidor.
 *
 * Dues vies:
 *  1. Galeta `clio_diad` (enllaç màgic + PIN): persona de camp (interventor, apoderat o
 *     coordinador sense compte de Clio).
 *  2. Sessió de Clio: la persona vinculada a l'usuari (DiaDPersona.userId) o, si no en té,
 *     un usuari amb `diad.warroom` (àmbit nacional; EDIT per fer triatge).
 *
 * L'abast fi (quines meses i elements pot veure o tocar) es decideix amb les funcions pures
 * de lib/diad-core.ts (dinsAmbit, potVeure, potActuar) a partir de `ActorDiaD`.
 */

import type { DiaDEleccio, DiaDEstatAcreditacio, DiaDRolPersona, DiaDTorn } from "@prisma/client";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { auth } from "./auth";
import { hasPermission } from "./permissions";
import { errorResponse } from "./api-utils";
import { CAPCALERES_DIAD } from "./diad";
import { GALETA_SESSIO, hashUa, uaCoincideix, verificaGaleta } from "./diad-acces-core";
import { clauAssignacio, dinsAmbit, type Ambit, type ActorAmbit, type Ubicacio } from "./diad-core";

export interface AssignacioActor {
  id: string;
  rol: DiaDRolPersona;
  mesaId: string | null;
  colegiId: string | null;
  municipiIne: string | null;
  torn: DiaDTorn;
  estatAcreditacio: DiaDEstatAcreditacio;
}

export interface ActorDiaD extends ActorAmbit {
  via: "GALETA" | "SESSIO_CLIO";
  eleccio: DiaDEleccio;
  eleccioId: string;
  personaId: string | null;
  persona: { id: string; nom: string; rolPrincipal: DiaDRolPersona; consentimentAt: Date | null; userId: string | null } | null;
  userId: string | null;
  userEmail: string | null;
  sessioId: string | null;
  assignacions: AssignacioActor[];
  ambits: Ambit[];
  warroom: boolean;
  warroomEdit: boolean;
  clauAssignacio: string | null;
  /** Nom per mostrar com a autor de missatges */
  nomAutor: string;
}

const ESTATS_VISIBLES = ["PREPARACIO", "ACTIVA", "ESCRUTINI", "TANCADA"] as const;

function llegeixGaleta(req: NextRequest): string | null {
  return req.cookies.get(GALETA_SESSIO)?.value ?? null;
}

async function carregaContextPersona(personaId: string) {
  const [assignacions, coordinacions] = await Promise.all([
    prisma.diaDAssignacio.findMany({ where: { personaId }, select: { id: true, rol: true, mesaId: true, colegiId: true, municipiIne: true, torn: true, estatAcreditacio: true } }),
    prisma.diaDCoordinacio.findMany({
      where: { personaId, actiu: true },
      select: { nivell: true, vegueriaCodi: true, comarcaCodi: true, municipiIne: true, colegiId: true, actiu: true, tornInici: true, tornFi: true, personaId: true },
    }),
  ]);
  // Un coordinador fora del seu torn continua veient el seu àmbit (només deixa de rebre escalades)
  const ambits: Ambit[] = coordinacions.map((c) => ({ nivell: c.nivell, vegueriaCodi: c.vegueriaCodi, comarcaCodi: c.comarcaCodi, municipiIne: c.municipiIne, colegiId: c.colegiId }));
  return { assignacions, ambits };
}

/**
 * Resol l'actor de la petició. `eleccioId` (o el paràmetre `?eleccio=`) tria l'elecció per
 * als usuaris de Clio; la galeta ja la porta implícita. Retorna null si no hi ha accés.
 */
export async function resolActorDiaD(req: NextRequest, opts: { eleccioId?: string | null } = {}): Promise<ActorDiaD | null> {
  const now = new Date();
  // ── 1. Galeta de camp ──
  const galeta = verificaGaleta(llegeixGaleta(req), now.getTime());
  if (galeta) {
    const sessio = await prisma.diaDSessio.findUnique({
      where: { id: galeta.sessioId },
      include: { acces: { select: { revocatAt: true, caducaAt: true, eleccioId: true } } },
    });
    if (sessio && !sessio.revocadaAt && sessio.caducaAt > now && !sessio.acces.revocatAt && sessio.acces.caducaAt > now) {
      const ua = hashUa(req.headers.get("user-agent"));
      if (uaCoincideix(sessio.uaHash, ua)) {
        const persona = await prisma.diaDPersona.findUnique({ where: { id: sessio.personaId }, select: { id: true, nom: true, rolPrincipal: true, consentimentAt: true, userId: true, actiu: true, eleccioId: true } });
        const eleccio = persona?.actiu ? await prisma.diaDEleccio.findUnique({ where: { id: persona.eleccioId } }) : null;
        if (persona && eleccio && eleccio.estat !== "ARXIVADA" && !eleccio.dadesPurgadesAt) {
          if (!sessio.darrerUsAt || now.getTime() - sessio.darrerUsAt.getTime() > 60_000) {
            await prisma.diaDSessio.update({ where: { id: sessio.id }, data: { darrerUsAt: now } }).catch(() => null);
          }
          const ctx = await carregaContextPersona(persona.id);
          return {
            via: "GALETA",
            eleccio,
            eleccioId: eleccio.id,
            personaId: persona.id,
            persona,
            userId: persona.userId,
            userEmail: null,
            sessioId: sessio.id,
            ...ctx,
            warroom: false,
            warroomEdit: false,
            clauAssignacio: clauAssignacio({ personaId: persona.id }),
            nomAutor: persona.nom,
          };
        }
      }
    }
  }

  // ── 2. Sessió de Clio ──
  const session = await auth();
  if (!session?.user || session.user.mcpOnly || session.user.municipiOnly) return null;
  const { id: userId, role, email } = session.user;
  const [wrView, wrEdit, incView, incEdit] = await Promise.all([
    hasPermission(userId, role, "diad.warroom", "VIEW"),
    hasPermission(userId, role, "diad.warroom", "EDIT"),
    hasPermission(userId, role, "diad.incidencies", "VIEW"),
    hasPermission(userId, role, "diad.incidencies", "EDIT"),
  ]);
  const warroom = wrView || incView;
  const warroomEdit = wrEdit || incEdit;
  const demanada = opts.eleccioId ?? req.nextUrl.searchParams.get("eleccio");
  let persona: { id: string; nom: string; rolPrincipal: DiaDRolPersona; consentimentAt: Date | null; userId: string | null; eleccioId: string } | null = null;
  let eleccio: DiaDEleccio | null = null;
  if (demanada) {
    eleccio = await prisma.diaDEleccio.findUnique({ where: { id: demanada } });
    if (!eleccio) return null;
    persona = await prisma.diaDPersona.findFirst({ where: { eleccioId: eleccio.id, userId, actiu: true }, select: { id: true, nom: true, rolPrincipal: true, consentimentAt: true, userId: true, eleccioId: true } });
  } else {
    persona = await prisma.diaDPersona.findFirst({
      where: { userId, actiu: true, eleccio: { estat: { in: [...ESTATS_VISIBLES] } } },
      orderBy: { eleccio: { data: "desc" } },
      select: { id: true, nom: true, rolPrincipal: true, consentimentAt: true, userId: true, eleccioId: true },
    });
    eleccio = persona
      ? await prisma.diaDEleccio.findUnique({ where: { id: persona.eleccioId } })
      : warroom
        ? (await prisma.diaDEleccio.findFirst({ where: { estat: { in: ["ACTIVA", "ESCRUTINI"] } }, orderBy: { data: "desc" } })) ??
          (await prisma.diaDEleccio.findFirst({ where: { estat: { in: [...ESTATS_VISIBLES] } }, orderBy: { data: "desc" } }))
        : null;
  }
  if (!eleccio || (!persona && !warroom)) return null;
  const ctx = persona ? await carregaContextPersona(persona.id) : { assignacions: [], ambits: [] as Ambit[] };
  // L'àmbit nacional (actuar a tot arreu) només amb EDIT: amb VIEW, `warroom` dona la lectura
  // de tot però les accions es decideixen pels àmbits propis de la persona vinculada
  const ambits = warroomEdit ? [{ nivell: "NACIONAL" as const }, ...ctx.ambits] : ctx.ambits;
  return {
    via: "SESSIO_CLIO",
    eleccio,
    eleccioId: eleccio.id,
    personaId: persona?.id ?? null,
    persona,
    userId,
    userEmail: email,
    sessioId: null,
    assignacions: ctx.assignacions,
    ambits,
    warroom,
    warroomEdit,
    clauAssignacio: clauAssignacio({ personaId: persona?.id, userId }),
    nomAutor: persona?.nom ?? session.user.name ?? "Coordinació",
  };
}

export type ResultatActor = { ok: true; actor: ActorDiaD } | { ok: false; response: Response };

/** Com resolActorDiaD però retorna directament la resposta 401 si no hi ha accés. */
export async function requireActorDiaD(req: NextRequest, opts: { eleccioId?: string | null; nomesCoordinadors?: boolean } = {}): Promise<ResultatActor> {
  const actor = await resolActorDiaD(req, opts);
  if (!actor) {
    const r = errorResponse("Cal iniciar sessió amb l'enllaç i el PIN", "UNAUTHORIZED", 401);
    Object.entries(CAPCALERES_DIAD).forEach(([k, v]) => r.headers.set(k, v));
    return { ok: false, response: r };
  }
  if (opts.nomesCoordinadors && !esCoordinador(actor)) {
    return { ok: false, response: errorResponse("Només per a coordinadors", "FORBIDDEN", 403) };
  }
  return { ok: true, actor };
}

export function esCoordinador(actor: ActorDiaD): boolean {
  return actor.warroom || actor.ambits.length > 0;
}

export interface MesaUbicada {
  id: string;
  colegiId: string | null;
  municipiIne: string;
  comarcaCodi: string | null;
  vegueriaCodi: string | null;
}

/**
 * Pot actuar sobre una mesa: assignació directa; apoderat del col·legi o del municipi;
 * coordinador amb la mesa dins l'àmbit; o war room (per escriure, amb EDIT; `lectura` =
 * només consultar, p. ex. una foto de l'acta, n'hi ha prou amb VIEW).
 */
export function potMesa(actor: Pick<ActorDiaD, "assignacions" | "ambits" | "warroom" | "warroomEdit">, mesa: MesaUbicada, lectura = false): boolean {
  if (lectura ? actor.warroom : actor.warroomEdit) return true;
  for (const a of actor.assignacions) {
    if (a.mesaId === mesa.id) return true;
    if (!a.mesaId && a.colegiId && a.colegiId === mesa.colegiId) return true;
    if (!a.mesaId && !a.colegiId && a.municipiIne && a.municipiIne === mesa.municipiIne) return true;
  }
  const u: Ubicacio = { mesaId: mesa.id, colegiId: mesa.colegiId, municipiIne: mesa.municipiIne, comarcaCodi: mesa.comarcaCodi, vegueriaCodi: mesa.vegueriaCodi };
  return actor.ambits.some((a) => dinsAmbit(a, u));
}

/** Filtre Prisma de meses dins dels àmbits de l'actor (null = totes). */
export function filtreMesesAmbit(actor: Pick<ActorDiaD, "ambits" | "warroom">): object | null {
  if (actor.warroom || actor.ambits.some((a) => a.nivell === "NACIONAL")) return null;
  const or = actor.ambits.map((a) => {
    switch (a.nivell) {
      case "VEGUERIA":
        return { vegueriaCodi: a.vegueriaCodi };
      case "COMARCA":
        return { comarcaCodi: a.comarcaCodi };
      case "MUNICIPI":
        return { municipiIne: a.municipiIne };
      default:
        return { colegiId: a.colegiId };
    }
  });
  return { OR: or.length ? or : [{ id: "__cap__" }] };
}

/** Carrega una mesa de l'elecció de l'actor i en comprova l'accés. */
export async function mesaDeActor(actor: ActorDiaD, mesaId: string) {
  const mesa = await prisma.diaDMesa.findFirst({ where: { id: mesaId, eleccioId: actor.eleccioId } });
  if (!mesa || !potMesa(actor, mesa)) return null;
  return mesa;
}

/** Camps d'auditoria de l'actor (userId de Clio si n'hi ha; personaId als details). */
export function autorAudit(actor: ActorDiaD) {
  return { userId: actor.userId, userEmail: actor.userEmail, sessionId: actor.sessioId };
}

/**
 * Actor "war room" per a les rutes de Clio (/api/dia-d/eleccions/[id]/…) que reutilitzen la
 * lògica de la cua: àmbit nacional, amb o sense permís de triatge.
 */
export function actorDeClio(user: { id: string; email?: string | null; name?: string | null }, eleccio: DiaDEleccio, edit: boolean): ActorDiaD {
  return {
    via: "SESSIO_CLIO",
    eleccio,
    eleccioId: eleccio.id,
    personaId: null,
    persona: null,
    userId: user.id,
    userEmail: user.email ?? null,
    sessioId: null,
    assignacions: [],
    // Com a resolActorDiaD: l'àmbit nacional (actuar) només amb permís d'edició
    ambits: edit ? [{ nivell: "NACIONAL" }] : [],
    warroom: true,
    warroomEdit: edit,
    clauAssignacio: clauAssignacio({ userId: user.id }),
    nomAutor: user.name ?? "Coordinació",
  };
}
