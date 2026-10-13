/**
 * Atles — lectura i escriptura dels catàlegs editables (servidor). Els elements sembrats
 * (`sistema`) o en ús es DESACTIVEN en comptes d'esborrar-se.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { CRITERIS_ESTAT, type CriteriEstat } from "./atles-model";
import { descriuCriteri } from "./atles-estats";
import { REGLES_IMPLEMENTADES } from "./atles-alertes";
import type { AtlesConfiguracio } from "./atles-contracte";
import type { CatalegNom } from "./atles-schemas";

const AMB_VALOR = new Set(["CONTACTES_MIN", "AFILIATS_MIN", "MILITANTS_JOVES_MIN", "ACTIVITAT_DIES", "REGIDORS_MIN"]);

export async function llegeixConfiguracio(): Promise<AtlesConfiguracio> {
  const [tipusOrgan, tipusCarrec, quadre, estats, estatsCand, regles, parametres] = await Promise.all([
    prisma.atlesTipusOrgan.findMany({ orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.atlesTipusCarrec.findMany({ orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.atlesQuadreMinim.findMany({ orderBy: [{ tipusOrganId: "asc" }, { ordre: "asc" }] }),
    prisma.atlesEstatImplantacio.findMany({ orderBy: { ordre: "asc" } }),
    prisma.atlesEstatCandidatura.findMany({ orderBy: { ordre: "asc" } }),
    prisma.atlesReglaAlerta.findMany({ orderBy: [{ ordre: "asc" }, { clau: "asc" }] }),
    prisma.atlesParametre.findMany({ orderBy: { clau: "asc" } }),
  ]);
  const versio = parametres.find((p) => p.clau === "seed.versio");
  const implementades = new Set<string>(REGLES_IMPLEMENTADES);
  return {
    tipusOrgan: tipusOrgan.map(({ createdAt: _c, updatedAt: _u, ...t }) => t),
    tipusCarrec: tipusCarrec.map(({ createdAt: _c, updatedAt: _u, ...t }) => t),
    quadreMinim: quadre,
    estatsImplantacio: estats.map((e) => ({
      id: e.id, clau: e.clau, nom: e.nom, ordre: e.ordre, color: e.color, presencia: e.presencia, descripcio: e.descripcio, refEstatuts: e.refEstatuts, actiu: e.actiu, sistema: e.sistema,
      criteris: ((Array.isArray(e.criteris) ? e.criteris : []) as unknown as CriteriEstat[]).map((c) => ({ ...c, descripcio: descriuCriteri(c) })),
    })),
    estatsCandidatura: estatsCand.map(({ createdAt: _c, updatedAt: _u, ...e }) => e),
    reglesAlerta: regles.map((r) => ({ id: r.id, clau: r.clau, nom: r.nom, descripcio: r.descripcio, severitat: r.severitat, activa: r.activa, notificar: r.notificar, parametres: (r.parametres && typeof r.parametres === "object" && !Array.isArray(r.parametres) ? r.parametres : {}) as Record<string, unknown>, refEstatuts: r.refEstatuts, ordre: r.ordre, sistema: r.sistema, implementada: implementades.has(r.clau) })),
    parametres: parametres.filter((p) => p.clau !== "seed.versio").map((p) => ({ clau: p.clau, valor: p.valor, descripcio: p.descripcio, updatedAt: p.updatedAt.toISOString() })),
    criterisDisponibles: CRITERIS_ESTAT.map((c) => ({ criteri: c, ambValor: AMB_VALOR.has(c), descripcio: descriuCriteri({ criteri: c, valor: AMB_VALOR.has(c) ? 1 : undefined }).replace(/ 1 /, " N ") })),
    versioSeed: versio ? Number(versio.valor) || null : null,
  };
}

export function validaCriteris(criteris: unknown): string | null {
  if (criteris === undefined) return null;
  if (!Array.isArray(criteris)) return "Criteris no vàlids";
  for (const c of criteris as Array<{ criteri: string }>) if (!(CRITERIS_ESTAT as readonly string[]).includes(c.criteri)) return `Criteri desconegut: ${c.criteri}`;
  return null;
}

/** Crea un element. Retorna l'id (o la clau, per als paràmetres). */
export async function creaElement(cataleg: CatalegNom, data: Record<string, unknown>): Promise<string> {
  switch (cataleg) {
    case "tipus-organ":
      return (await prisma.atlesTipusOrgan.create({ data: data as Prisma.AtlesTipusOrganCreateInput })).id;
    case "tipus-carrec":
      return (await prisma.atlesTipusCarrec.create({ data: data as Prisma.AtlesTipusCarrecCreateInput })).id;
    case "quadre-minim":
      return (await prisma.atlesQuadreMinim.create({ data: data as Prisma.AtlesQuadreMinimUncheckedCreateInput })).id;
    case "estats-implantacio":
      return (await prisma.atlesEstatImplantacio.create({ data: data as Prisma.AtlesEstatImplantacioCreateInput })).id;
    case "estats-candidatura":
      return (await prisma.atlesEstatCandidatura.create({ data: data as Prisma.AtlesEstatCandidaturaCreateInput })).id;
    case "regles-alerta":
      return (await prisma.atlesReglaAlerta.create({ data: data as Prisma.AtlesReglaAlertaCreateInput })).id;
    case "parametres": {
      const { clau, valor, descripcio } = data as { clau: string; valor: unknown; descripcio?: string | null };
      await prisma.atlesParametre.upsert({ where: { clau }, update: { valor: valor as Prisma.InputJsonValue, descripcio: descripcio ?? undefined }, create: { clau, valor: valor as Prisma.InputJsonValue, descripcio: descripcio ?? null } });
      return clau;
    }
  }
}

export async function actualitzaElement(cataleg: CatalegNom, id: string, data: Record<string, unknown>): Promise<boolean> {
  const { clau: _ignora, ...d } = data;
  try {
    switch (cataleg) {
      case "tipus-organ":
        await prisma.atlesTipusOrgan.update({ where: { id }, data: d });
        break;
      case "tipus-carrec":
        await prisma.atlesTipusCarrec.update({ where: { id }, data: d });
        break;
      case "quadre-minim":
        await prisma.atlesQuadreMinim.update({ where: { id }, data: d });
        break;
      case "estats-implantacio":
        await prisma.atlesEstatImplantacio.update({ where: { id }, data: d as Prisma.AtlesEstatImplantacioUpdateInput });
        break;
      case "estats-candidatura":
        await prisma.atlesEstatCandidatura.update({ where: { id }, data: d });
        break;
      case "regles-alerta":
        await prisma.atlesReglaAlerta.update({ where: { id }, data: d as Prisma.AtlesReglaAlertaUpdateInput });
        break;
      case "parametres":
        if (id === "seed.versio") return false;
        await prisma.atlesParametre.update({ where: { clau: id }, data: { ...(d.valor !== undefined ? { valor: d.valor as Prisma.InputJsonValue } : {}), ...(d.descripcio !== undefined ? { descripcio: d.descripcio as string | null } : {}) } });
        break;
    }
    return true;
  } catch {
    return false;
  }
}

/** Esborra o, si és del sistema o està en ús, desactiva. Retorna "ESBORRAT" | "DESACTIVAT" | null (no trobat). */
export async function eliminaElement(cataleg: CatalegNom, id: string): Promise<"ESBORRAT" | "DESACTIVAT" | null> {
  switch (cataleg) {
    case "tipus-organ": {
      const t = await prisma.atlesTipusOrgan.findUnique({ where: { id }, select: { sistema: true, _count: { select: { organs: true } } } });
      if (!t) return null;
      if (t.sistema || t._count.organs) return (await prisma.atlesTipusOrgan.update({ where: { id }, data: { actiu: false } }), "DESACTIVAT");
      await prisma.atlesTipusOrgan.delete({ where: { id } });
      return "ESBORRAT";
    }
    case "tipus-carrec": {
      const t = await prisma.atlesTipusCarrec.findUnique({ where: { id }, select: { sistema: true, _count: { select: { carrecs: true, regidors: true } } } });
      if (!t) return null;
      if (t.sistema || t._count.carrecs || t._count.regidors) return (await prisma.atlesTipusCarrec.update({ where: { id }, data: { actiu: false } }), "DESACTIVAT");
      await prisma.atlesTipusCarrec.delete({ where: { id } });
      return "ESBORRAT";
    }
    case "quadre-minim": {
      const q = await prisma.atlesQuadreMinim.findUnique({ where: { id }, select: { id: true } });
      if (!q) return null;
      await prisma.atlesQuadreMinim.delete({ where: { id } });
      return "ESBORRAT";
    }
    case "estats-implantacio": {
      const e = await prisma.atlesEstatImplantacio.findUnique({ where: { id }, select: { sistema: true, _count: { select: { implantacionsManuals: true } } } });
      if (!e) return null;
      if (e.sistema || e._count.implantacionsManuals) return (await prisma.atlesEstatImplantacio.update({ where: { id }, data: { actiu: false } }), "DESACTIVAT");
      await prisma.atlesEstatImplantacio.delete({ where: { id } });
      return "ESBORRAT";
    }
    case "estats-candidatura": {
      const e = await prisma.atlesEstatCandidatura.findUnique({ where: { id }, select: { sistema: true, _count: { select: { candidatures: true } } } });
      if (!e) return null;
      if (e.sistema || e._count.candidatures) return (await prisma.atlesEstatCandidatura.update({ where: { id }, data: { actiu: false } }), "DESACTIVAT");
      await prisma.atlesEstatCandidatura.delete({ where: { id } });
      return "ESBORRAT";
    }
    case "regles-alerta": {
      const r = await prisma.atlesReglaAlerta.findUnique({ where: { id }, select: { sistema: true } });
      if (!r) return null;
      if (r.sistema) return (await prisma.atlesReglaAlerta.update({ where: { id }, data: { activa: false } }), "DESACTIVAT");
      await prisma.atlesReglaAlerta.delete({ where: { id } });
      return "ESBORRAT";
    }
    case "parametres": {
      if (id === "seed.versio") return null;
      const p = await prisma.atlesParametre.findUnique({ where: { clau: id }, select: { clau: true } });
      if (!p) return null;
      await prisma.atlesParametre.delete({ where: { clau: id } });
      return "ESBORRAT";
    }
  }
}
