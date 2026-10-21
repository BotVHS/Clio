/**
 * Identitats (NOMÉS servidor): aplica la detecció de duplicats (lib/investigacio/dedup.ts)
 * a la BD. Les fusions automàtiques creen o amplien una InvIdentitat; la resta queda com
 * a suggeriment PENDENT. Separar una entitat marca els parells com a REBUTJAT perquè no
 * es tornin a fusionar mai automàticament.
 */

import type { InvTipusEntitat } from "@prisma/client";
import { prisma } from "../prisma";
import { clauParell, detectaDuplicats } from "./dedup";
import { tokensNom } from "./noms";

/** Nom canònic d'un grup: la forma més freqüent; en cas d'empat, la que té més paraules */
function nomCanonic(noms: string[]): string {
  const comptes = new Map<string, number>();
  for (const n of noms) comptes.set(n, (comptes.get(n) ?? 0) + 1);
  return [...comptes.entries()].sort((a, b) => b[1] - a[1] || tokensNom(b[0]).length - tokensNom(a[0]).length || b[0].length - a[0].length)[0][0];
}

/** Fusiona entitats en una sola identitat (crea, amplia o uneix identitats existents) */
export async function fusiona(entitatIds: string[], opts: { metode: string; confianca: number; userId?: string | null; auto?: boolean }): Promise<string | null> {
  const ids = [...new Set(entitatIds)];
  if (ids.length < 2) return null;
  const ents = await prisma.invEntitat.findMany({ where: { id: { in: ids } }, select: { id: true, nom: true, tipus: true, identitatId: true } });
  if (ents.length < 2) return null;
  const tipus = ents[0].tipus as InvTipusEntitat;
  if (ents.some((e) => e.tipus !== tipus)) throw new Error("No es poden fusionar empreses amb persones");
  const identitatsPrevies = [...new Set(ents.map((e) => e.identitatId).filter((x): x is string => !!x))];
  // Totes les entitats de les identitats prèvies també hi entren
  const membres = identitatsPrevies.length
    ? await prisma.invEntitat.findMany({ where: { OR: [{ id: { in: ids } }, { identitatId: { in: identitatsPrevies } }] }, select: { id: true, nom: true } })
    : ents;
  const nom = nomCanonic(membres.map((m) => m.nom));
  return prisma.$transaction(async (tx) => {
    let identitatId = identitatsPrevies[0];
    if (identitatId) {
      await tx.invIdentitat.update({ where: { id: identitatId }, data: { nomCanonic: nom, ...(opts.auto ? {} : { metode: "MANUAL", confianca: 1 }) } });
    } else {
      identitatId = (await tx.invIdentitat.create({ data: { nomCanonic: nom, tipus, metode: opts.auto ? opts.metode : "MANUAL", confianca: opts.confianca, creatPerId: opts.userId ?? null } })).id;
    }
    await tx.invEntitat.updateMany({ where: { id: { in: membres.map((m) => m.id) } }, data: { identitatId } });
    if (identitatsPrevies.length > 1) await tx.invIdentitat.deleteMany({ where: { id: { in: identitatsPrevies.slice(1) } } });
    // Els suggeriments entre aquestes entitats queden resolts
    const totes = membres.map((m) => m.id);
    await tx.invSuggerimentFusio.updateMany({
      where: { entitatAId: { in: totes }, entitatBId: { in: totes }, estat: "PENDENT" },
      data: { estat: opts.auto ? "AUTO" : "ACCEPTAT", deciditPerId: opts.userId ?? null, deciditAt: new Date() },
    });
    return identitatId;
  });
}

/** Treu una entitat de la seva identitat; els parells amb la resta queden REBUTJATS */
export async function separa(entitatId: string, userId?: string | null) {
  const e = await prisma.invEntitat.findUnique({ where: { id: entitatId }, select: { identitatId: true } });
  if (!e?.identitatId) return;
  const altres = await prisma.invEntitat.findMany({ where: { identitatId: e.identitatId, id: { not: entitatId } }, select: { id: true, nom: true } });
  await prisma.$transaction(async (tx) => {
    await tx.invEntitat.update({ where: { id: entitatId }, data: { identitatId: null } });
    for (const a of altres) {
      const [x, y] = entitatId < a.id ? [entitatId, a.id] : [a.id, entitatId];
      await tx.invSuggerimentFusio.upsert({
        where: { entitatAId_entitatBId: { entitatAId: x, entitatBId: y } },
        create: { entitatAId: x, entitatBId: y, puntuacio: 0, motius: ["Separat manualment"], estat: "REBUTJAT", deciditPerId: userId ?? null, deciditAt: new Date() },
        update: { estat: "REBUTJAT", deciditPerId: userId ?? null, deciditAt: new Date() },
      });
    }
    if (altres.length <= 1) {
      await tx.invEntitat.updateMany({ where: { identitatId: e.identitatId }, data: { identitatId: null } });
      await tx.invIdentitat.delete({ where: { id: e.identitatId! } });
    } else {
      await tx.invIdentitat.update({ where: { id: e.identitatId! }, data: { nomCanonic: nomCanonic(altres.map((x) => x.nom)) } });
    }
  });
}

export async function rebutjaSuggeriment(id: string, userId?: string | null) {
  await prisma.invSuggerimentFusio.update({ where: { id }, data: { estat: "REBUTJAT", deciditPerId: userId ?? null, deciditAt: new Date() } });
}

/**
 * Recalcula duplicats entre les entitats indicades (normalment, les d'una investigació):
 * aplica les fusions automàtiques i desa els suggeriments nous.
 */
export async function recalculaDuplicats(entitatIds: string[]): Promise<{ fusions: number; suggeriments: number }> {
  if (entitatIds.length < 2) return { fusions: 0, suggeriments: 0 };
  const ents = await prisma.invEntitat.findMany({ where: { id: { in: entitatIds } }, select: { id: true, tipus: true, nom: true, cif: true, identitatId: true } });
  const enllacos = await prisma.invEnllac.findMany({ where: { OR: [{ origenId: { in: entitatIds } }, { destiId: { in: entitatIds } }] }, select: { origenId: true, destiId: true } });
  const decidits = await prisma.invSuggerimentFusio.findMany({
    where: { entitatAId: { in: entitatIds }, entitatBId: { in: entitatIds } },
    select: { entitatAId: true, entitatBId: true, estat: true },
  });
  const rebutjats = new Set(decidits.filter((d) => d.estat === "REBUTJAT").map((d) => clauParell(d.entitatAId, d.entitatBId)));
  const existents = new Set(decidits.map((d) => clauParell(d.entitatAId, d.entitatBId)));
  // Els noms de les empreses veïnes (per als motius) es carreguen apart
  const veines = [...new Set(enllacos.flatMap((e) => [e.origenId, e.destiId]))].filter((id) => !entitatIds.includes(id));
  const nomsVeines = veines.length ? await prisma.invEntitat.findMany({ where: { id: { in: veines } }, select: { id: true, nom: true } }) : [];
  const nomsPer = new Map([...ents, ...nomsVeines].map((e) => [e.id, e.nom]));

  const parells = detectaDuplicats(ents.map((e) => ({ ...e, tipus: e.tipus as "EMPRESA" | "PERSONA" })), enllacos, { rebutjats, nomsPer });
  let fusions = 0;
  let suggeriments = 0;
  for (const p of parells) {
    if (p.auto) {
      await fusiona([p.a, p.b], { metode: p.metode, confianca: p.puntuacio, auto: true });
      await prisma.invSuggerimentFusio.upsert({
        where: { entitatAId_entitatBId: { entitatAId: p.a, entitatBId: p.b } },
        create: { entitatAId: p.a, entitatBId: p.b, puntuacio: p.puntuacio, motius: p.motius, estat: "AUTO", deciditAt: new Date() },
        update: {},
      });
      fusions++;
    } else if (!existents.has(clauParell(p.a, p.b))) {
      await prisma.invSuggerimentFusio.create({ data: { entitatAId: p.a, entitatBId: p.b, puntuacio: p.puntuacio, motius: p.motius } }).catch(() => null);
      suggeriments++;
    }
  }
  return { fusions, suggeriments };
}
