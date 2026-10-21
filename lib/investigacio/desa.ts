/**
 * Persistència de les dades de datoscif (NOMÉS servidor): entitats, vincles amb
 * l'historial de mandats, fitxes i actes del BORME. Totes les funcions són
 * idempotents: tornar a descarregar una entitat actualitza, no duplica.
 */

import { createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { clauNom, normalitza } from "./noms";
import { dataIso, normalitzaCarrec } from "./carrecs";
import type { Acte, Fitxa, LinkVinculacio, NodeVinculacio, PaginaCarrecs, TipusDatoscif } from "./datoscif-parse";
import type { ParamsVinculacions } from "./datoscif";

export interface EntitatNova {
  slug: string;
  nom: string;
  tipus: TipusDatoscif;
  uri?: string | null;
  robinson?: boolean;
  ultimaVigencia?: string | null;
  nomNou?: string | null;
}

export interface Mandat {
  desde: string | null;
  fins: string | null;
}

/** Crea les entitats que no existeixen i retorna slug → id de totes */
export async function asseguraEntitats(llista: EntitatNova[]): Promise<Map<string, string>> {
  const perSlug = new Map<string, EntitatNova>();
  for (const e of llista) if (e.slug && !perSlug.has(e.slug)) perSlug.set(e.slug, e);
  const slugs = [...perSlug.keys()];
  if (!slugs.length) return new Map();
  const existents = await prisma.invEntitat.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true, robinson: true, ultimaVigencia: true } });
  const fets = new Set(existents.map((e) => e.slug));
  const nous = slugs.filter((s) => !fets.has(s)).map((s) => perSlug.get(s)!);
  if (nous.length) {
    await prisma.invEntitat.createMany({
      data: nous.map((e) => ({
        slug: e.slug, nom: e.nom, tipus: e.tipus, uri: e.uri ?? null, robinson: !!e.robinson, ultimaVigencia: e.ultimaVigencia ?? null,
        nomNou: e.nomNou ?? null, nomNormalitzat: normalitza(e.nom), clauNom: clauNom(e.nom, e.tipus),
      })),
      skipDuplicates: true,
    });
  }
  // Actualitza el que pot canviar (Robinson, última vigència)
  for (const ex of existents) {
    const n = perSlug.get(ex.slug)!;
    const vig = n.ultimaVigencia ?? null;
    if ((n.robinson && !ex.robinson) || (vig && vig !== ex.ultimaVigencia)) {
      await prisma.invEntitat.update({ where: { id: ex.id }, data: { robinson: ex.robinson || !!n.robinson, ...(vig ? { ultimaVigencia: vig } : {}) } });
    }
  }
  const tots = await prisma.invEntitat.findMany({ where: { slug: { in: slugs } }, select: { id: true, slug: true } });
  return new Map(tots.map((e) => [e.slug, e.id]));
}

const ordenaMandats = (m: Mandat[]) =>
  [...m].sort((a, b) => (dataIso(b.fins) ?? "9999").localeCompare(dataIso(a.fins) ?? "9999") || (dataIso(b.desde) ?? "").localeCompare(dataIso(a.desde) ?? ""));

/** Fusiona mandats: mateix «fins» (o tots dos vigents) = mateix mandat */
export function fusionaMandats(a: Mandat[], b: Mandat[]): Mandat[] {
  const m = new Map<string, Mandat>();
  for (const x of [...a, ...b]) {
    const k = x.fins ?? "VIGENT";
    const prev = m.get(k);
    m.set(k, { desde: prev?.desde ?? x.desde ?? null, fins: x.fins ?? null });
  }
  return ordenaMandats([...m.values()]);
}

interface VincleNou {
  origenSlug: string;
  destiSlug: string;
  carrec: string;
  organAdmin?: string | null;
  mandats: Mandat[];
  /** El conjunt de mandats és complet (inclou vigents i antics) i pot desactivar un vincle */
  complet: boolean;
  font: "VINCULACIONS" | "CARRECS" | "FITXA";
}

/** Desa vincles agregant mandats per (origen, destí, càrrec normalitzat) */
export async function desaVincles(vincles: VincleNou[], ids: Map<string, string>): Promise<number> {
  const agregats = new Map<string, VincleNou>();
  for (const v of vincles) {
    const carrec = normalitzaCarrec(v.carrec);
    const k = `${v.origenSlug}|${v.destiSlug}|${carrec}`;
    const prev = agregats.get(k);
    if (prev) prev.mandats = fusionaMandats(prev.mandats, v.mandats);
    else agregats.set(k, { ...v, carrec, mandats: fusionaMandats([], v.mandats) });
  }
  const llista = [...agregats.values()].filter((v) => ids.has(v.origenSlug) && ids.has(v.destiSlug));
  if (!llista.length) return 0;
  const origens = [...new Set(llista.map((v) => ids.get(v.origenSlug)!))];
  const existents = await prisma.invEnllac.findMany({
    where: { origenId: { in: origens } },
    select: { id: true, origenId: true, destiId: true, carrec: true, mandats: true, actiu: true, desde: true },
  });
  const perClau = new Map(existents.map((e) => [`${e.origenId}|${e.destiId}|${e.carrec}`, e]));
  const crear: Prisma.InvEnllacCreateManyInput[] = [];
  let canvis = 0;
  for (const v of llista) {
    const origenId = ids.get(v.origenSlug)!;
    const destiId = ids.get(v.destiSlug)!;
    const ex = perClau.get(`${origenId}|${destiId}|${v.carrec}`);
    const mandats = fusionaMandats((ex?.mandats as Mandat[] | null) ?? [], v.mandats);
    const nouVigent = v.mandats.some((m) => !m.fins);
    const actiu = nouVigent || (!!ex?.actiu && !v.complet);
    // Si ja no és vigent, el mandat «VIGENT» antic desapareix
    const finals = actiu ? mandats : mandats.filter((m) => m.fins);
    const darrer = finals[0];
    const desde = (actiu ? finals.find((m) => !m.fins)?.desde : darrer?.desde) ?? ex?.desde ?? null;
    const dades = { actiu, mandats: finals as unknown as Prisma.InputJsonValue, fins: actiu ? null : darrer?.fins ?? null, desde, vistAt: new Date() };
    if (ex) {
      await prisma.invEnllac.update({ where: { id: ex.id }, data: { ...dades, ...(v.organAdmin ? { organAdmin: v.organAdmin } : {}) } });
    } else {
      crear.push({ origenId, destiId, carrec: v.carrec, organAdmin: v.organAdmin ?? null, font: v.font, ...dades });
    }
    canvis++;
  }
  if (crear.length) await prisma.invEnllac.createMany({ data: crear, skipDuplicates: true });
  return canvis;
}

/** Desa la resposta de tipo=vinculaciones */
export async function desaVinculacions(res: { nodes: NodeVinculacio[]; links: LinkVinculacio[] }, params: ParamsVinculacions) {
  const ids = await asseguraEntitats(res.nodes.map((n) => ({ slug: n.slug, nom: n.nom, tipus: n.tipus, uri: n.uri, robinson: n.robinson, ultimaVigencia: n.fins })));
  // Els links poden referenciar nodes que no venen a la llista: es creen amb el slug com a nom
  const falten = [...new Set(res.links.flatMap((l) => [l.origen, l.desti]))].filter((s) => !ids.has(s));
  if (falten.length) {
    const extra = await asseguraEntitats(falten.map((s) => ({ slug: s, nom: s.replace(/-/g, " "), tipus: res.links.some((l) => l.desti === s) ? "EMPRESA" : "PERSONA" })));
    for (const [k, v] of extra) ids.set(k, v);
  }
  await desaVincles(
    res.links.map((l) => ({
      origenSlug: l.origen, destiSlug: l.desti, carrec: l.carrec, organAdmin: l.organAdmin,
      mandats: [{ desde: null, fins: l.fins }], complet: params.activo === 2, font: "VINCULACIONS" as const,
    })),
    ids
  );
  return ids;
}

/** Desa una pàgina de tipo=cargos (aporta les dates d'inici) */
export async function desaPaginaCarrecs(p: PaginaCarrecs) {
  const ids = await asseguraEntitats(p.carrecs.flatMap((c) => [
    { slug: c.empresaSlug, nom: c.empresaNom, tipus: "EMPRESA" as const, uri: c.empresaUri },
    { slug: c.titularSlug, nom: c.titularNom, tipus: c.titularTipus, uri: c.titularUri },
  ]));
  await desaVincles(p.carrecs.map((c) => ({
    origenSlug: c.titularSlug, destiSlug: c.empresaSlug, carrec: c.carrec, mandats: [{ desde: c.desde, fins: c.fins }], complet: false, font: "CARRECS" as const,
  })), ids);
  return ids;
}

/** Desa les dades de la fitxa HTML, els càrrecs de la primera pàgina i els actes */
export async function desaFitxa(entitat: { id: string; slug: string; tipus: TipusDatoscif }, f: Fitxa) {
  await prisma.invEntitat.update({
    where: { id: entitat.id },
    data: {
      ...(f.nom ? { nom: f.nom, nomNormalitzat: normalitza(f.nom), clauNom: clauNom(f.nom, entitat.tipus) } : {}),
      cif: f.cif, adreca: f.adreca, codiPostal: f.codiPostal, municipi: f.municipi, provincia: f.provincia,
      capitalSocial: f.capitalSocial, telefon: f.telefon, objecteSocial: f.objecteSocial,
      formaJuridica: f.razoSocial ? formaJuridica(f.razoSocial) : null,
      estatEmpresa: f.estatEmpresa,
      dades: {
        organAdministracio: f.organAdministracio, capitalEur: f.capitalEur, coordenades: f.coordenades, organigrama: f.organigrama,
        comptadors: f.comptadors, codisCarrec: f.codisCarrec, tokenActes: f.tokenActes, camps: f.camps,
      } as Prisma.InputJsonValue,
      fitxaAt: new Date(),
    },
  });
  if (f.carrecs.length) {
    const titulars = await asseguraEntitats(f.carrecs.map((c) => ({ slug: c.slug, nom: c.nom, tipus: c.tipus })));
    titulars.set(entitat.slug, entitat.id);
    await desaVincles(f.carrecs.map((c) => (entitat.tipus === "EMPRESA"
      ? { origenSlug: c.slug, destiSlug: entitat.slug, carrec: c.carrec, mandats: [{ desde: c.desde, fins: c.fins }], complet: false, font: "FITXA" as const }
      : { origenSlug: entitat.slug, destiSlug: c.slug, carrec: c.carrec, mandats: [{ desde: c.desde, fins: c.fins }], complet: false, font: "FITXA" as const })), titulars);
  }
  if (f.actes.length) await desaActes(entitat.id, f.actes);
}

export async function desaActes(entitatId: string, actes: Acte[]): Promise<number> {
  if (!actes.length) return 0;
  const r = await prisma.invActe.createMany({
    data: actes.map((a) => ({
      entitatId, data: a.data, dataIso: dataIso(a.data), tipus: a.tipus,
      detall: { carrecs: a.carrecs, linies: a.linies } as Prisma.InputJsonValue,
      dadesRegistrals: a.dadesRegistrals, cve: a.cve, pdfUrl: a.pdfUrl, registre: a.registre,
      hash: createHash("sha1").update(JSON.stringify([a.data, a.tipus, a.carrecs, a.linies, a.cve])).digest("hex"),
    })),
    skipDuplicates: true,
  });
  return r.count;
}

/** «CURTIDOS CODINA SA» → «SA» */
export function formaJuridica(rao: string): string | null {
  const m = normalitza(rao).match(/\b(slu|sau|sll|slne|slp|sl|sa|scp|sccl|scoop|coop|cb|srl|sat|aie|ute)$/);
  return m ? m[1].toUpperCase() : null;
}
