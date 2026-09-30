/**
 * Vincles Drive ↔ registres de Clio (DriveEnllac) — part amb BD. NOMÉS servidor.
 *
 *  - resolveEntitats: títol/URL de les entitats vinculades (1 query per tipus).
 *  - allowedEnllacTipus: tipus d'entitat als quals l'usuari té accés (permís del mòdul).
 *  - searchEntitats: cercador de text (ILIKE) per al selector "Afegir vincle".
 *    No es reutilitza lib/cerca-universal.ts perquè és semàntica (un embedding per
 *    consulta): per a un autocompletat cal coincidència literal i barata.
 *  - suggestEntitats: suggeriments per similitud entre l'embedding del fitxer i
 *    el de les entitats (només les que ja en tenen).
 */

import type { Prisma, Role } from "@prisma/client";
import { prisma } from "./prisma";
import { hasPermission } from "./permissions";
import {
  ENLLAC_TIPUS,
  ENLLAC_TIPUS_INFO,
  asVector,
  entitatKey,
  entitatUrl,
  intervencioTitle,
  postSocialTitle,
  rankBySimilarity,
  truncateText,
  type DriveEnllacTipus,
} from "./drive-enllacos-core";

export interface EntitatResumida {
  tipus: DriveEnllacTipus;
  id: string;
  title: string;
  subtitle: string | null;
  date: string | null;
  url: string | null;
}

interface SessionUserLike {
  id: string;
  role: Role;
}

/** Tipus d'entitat que l'usuari pot veure (permís VIEW del mòdul corresponent). */
export async function allowedEnllacTipus(user: SessionUserLike): Promise<Set<DriveEnllacTipus>> {
  const checks = await Promise.all(
    ENLLAC_TIPUS.map(async (t) => [t, await canAccessEnllacTipus(user, t)] as const)
  );
  return new Set(checks.filter(([, ok]) => ok).map(([t]) => t));
}

export async function canAccessEnllacTipus(user: SessionUserLike, tipus: DriveEnllacTipus): Promise<boolean> {
  // Entitats compartimentades (decrets municipals): mai des del Drive, ni per als admins
  const permKey = ENLLAC_TIPUS_INFO[tipus].permKey;
  if (permKey === null) return false;
  return hasPermission(user.id, user.role, permKey, "VIEW");
}

/**
 * Resol títol, data i URL de les entitats. Les que no existeixen (eliminades)
 * no apareixen al Map resultant (clau: entitatKey).
 */
export async function resolveEntitats(
  refs: ReadonlyArray<{ tipus: DriveEnllacTipus; id: string }>
): Promise<Map<string, EntitatResumida>> {
  const byTipus = new Map<DriveEnllacTipus, string[]>();
  for (const r of refs) byTipus.set(r.tipus, [...(byTipus.get(r.tipus) ?? []), r.id]);
  const out = new Map<string, EntitatResumida>();
  const put = (e: EntitatResumida) => out.set(entitatKey(e.tipus, e.id), e);

  await Promise.all(
    Array.from(byTipus.entries()).map(async ([tipus, idsRaw]) => {
      const ids = Array.from(new Set(idsRaw));
      switch (tipus) {
        case "INTERVENCIO": {
          const rows = await prisma.intervencio.findMany({
            where: { id: { in: ids } },
            select: { id: true, politic: true, tipusIntervencio: true, data: true, resum: true },
          });
          rows.forEach((r) => put({
            tipus, id: r.id, title: intervencioTitle(r.politic, r.tipusIntervencio),
            subtitle: truncateText(r.resum), date: r.data.toISOString(), url: entitatUrl(tipus, r.id),
          }));
          break;
        }
        case "PROPOSTA_RESOLUCIO": {
          const rows = await prisma.propostaResolucio.findMany({
            where: { id: { in: ids } },
            select: { id: true, titol: true, numero: true, data: true },
          });
          rows.forEach((r) => put({
            tipus, id: r.id, title: r.titol, subtitle: r.numero ? `Núm. ${r.numero}` : null,
            date: r.data.toISOString(), url: entitatUrl(tipus, r.id),
          }));
          break;
        }
        case "MUNICIPI_DECRET": {
          const rows = await prisma.municipiDecret.findMany({
            where: { id: { in: ids } },
            select: { id: true, titol: true, ajuntament: true, data: true },
          });
          rows.forEach((r) => put({
            tipus, id: r.id, title: r.titol, subtitle: r.ajuntament ?? null,
            date: r.data.toISOString(), url: entitatUrl(tipus, r.id),
          }));
          break;
        }
        case "CONEIXEMENT": {
          const rows = await prisma.documentConeixement.findMany({
            where: { id: { in: ids } },
            select: { id: true, nom: true, fitxerNom: true, createdAt: true },
          });
          rows.forEach((r) => put({
            tipus, id: r.id, title: r.nom, subtitle: r.fitxerNom,
            date: r.createdAt.toISOString(), url: entitatUrl(tipus, r.id),
          }));
          break;
        }
        case "POST_SOCIAL": {
          const rows = await prisma.postSocial.findMany({
            where: { id: { in: ids } },
            select: { id: true, compteId: true, textPost: true, dataPublicacio: true, compte: { select: { nom: true } } },
          });
          rows.forEach((r) => put({
            tipus, id: r.id, title: postSocialTitle(r.compte.nom, r.textPost), subtitle: null,
            date: r.dataPublicacio.toISOString(), url: entitatUrl(tipus, r.id, { compteId: r.compteId }),
          }));
          break;
        }
        case "MUNICIPI": {
          const rows = await prisma.municipi.findMany({
            where: { id: { in: ids } },
            select: { id: true, nom: true, comarca: { select: { nom: true } } },
          });
          rows.forEach((r) => put({
            tipus, id: r.id, title: r.nom, subtitle: r.comarca.nom, date: null, url: entitatUrl(tipus, r.id, { nom: r.nom }),
          }));
          break;
        }
        case "NOTICIA": {
          const rows = await prisma.noticia.findMany({
            where: { id: { in: ids } },
            select: { id: true, titol: true, url: true, publicatAt: true, periodic: { select: { nom: true } } },
          });
          rows.forEach((r) => put({
            tipus, id: r.id, title: r.titol, subtitle: r.periodic.nom,
            date: r.publicatAt.toISOString(), url: entitatUrl(tipus, r.id, { url: r.url }),
          }));
          break;
        }
      }
    })
  );
  return out;
}

/** Comprova que l'entitat existeix. */
export async function entitatExists(tipus: DriveEnllacTipus, id: string): Promise<boolean> {
  return (await resolveEntitats([{ tipus, id }])).has(entitatKey(tipus, id));
}

const SEARCH_LIMIT_PER_TIPUS = 6;

/** Cerca literal (insensible a majúscules) d'entitats vinculables. */
export async function searchEntitats(
  q: string,
  allowed: ReadonlySet<DriveEnllacTipus>,
  only?: DriveEnllacTipus | null
): Promise<EntitatResumida[]> {
  const contains = { contains: q, mode: "insensitive" as Prisma.QueryMode };
  const tipusList = ENLLAC_TIPUS.filter((t) => allowed.has(t) && (!only || only === t));
  const take = SEARCH_LIMIT_PER_TIPUS;

  const results = await Promise.all(
    tipusList.map(async (tipus): Promise<Array<{ tipus: DriveEnllacTipus; id: string }>> => {
      switch (tipus) {
        case "INTERVENCIO":
          return (await prisma.intervencio.findMany({
            where: { OR: [{ politic: contains }, { resum: contains }, { tags: { has: q } }] },
            orderBy: { data: "desc" }, take, select: { id: true },
          })).map((r) => ({ tipus, id: r.id }));
        case "PROPOSTA_RESOLUCIO":
          return (await prisma.propostaResolucio.findMany({
            where: { OR: [{ titol: contains }, { numero: contains }, { resum: contains }] },
            orderBy: { data: "desc" }, take, select: { id: true },
          })).map((r) => ({ tipus, id: r.id }));
        case "MUNICIPI_DECRET":
          return (await prisma.municipiDecret.findMany({
            where: { OR: [{ titol: contains }, { numero: contains }, { ajuntament: contains }] },
            orderBy: { data: "desc" }, take, select: { id: true },
          })).map((r) => ({ tipus, id: r.id }));
        case "CONEIXEMENT":
          return (await prisma.documentConeixement.findMany({
            where: { OR: [{ nom: contains }, { fitxerNom: contains }] },
            orderBy: { createdAt: "desc" }, take, select: { id: true },
          })).map((r) => ({ tipus, id: r.id }));
        case "POST_SOCIAL":
          return (await prisma.postSocial.findMany({
            where: { OR: [{ textPost: contains }, { compte: { nom: contains } }] },
            orderBy: { dataPublicacio: "desc" }, take, select: { id: true },
          })).map((r) => ({ tipus, id: r.id }));
        case "MUNICIPI":
          return (await prisma.municipi.findMany({
            where: { OR: [{ nom: contains }, { sinonims: { some: { nom: contains } } }] },
            orderBy: { nom: "asc" }, take, select: { id: true },
          })).map((r) => ({ tipus, id: r.id }));
        case "NOTICIA":
          return (await prisma.noticia.findMany({
            where: { OR: [{ titol: contains }, { resumIA: contains }, { temes: { has: q } }] },
            orderBy: { publicatAt: "desc" }, take, select: { id: true },
          })).map((r) => ({ tipus, id: r.id }));
      }
    })
  );
  const refs = results.flat();
  const resolved = await resolveEntitats(refs);
  return refs
    .map((r) => resolved.get(entitatKey(r.tipus, r.id)))
    .filter((e): e is EntitatResumida => !!e);
}

/**
 * Suggeriments de vincle per a un fitxer: entitats amb embedding semblant al del
 * fitxer. Retorna [] si el fitxer no té embedding (no processat amb IA).
 * Escaneja els embeddings de cada tipus permès (mateix enfocament que la cerca
 * universal); els posts socials només si són a la Base de Coneixement.
 */
export async function suggestEntitats(
  nodeEmbedding: unknown,
  allowed: ReadonlySet<DriveEnllacTipus>,
  exclude: ReadonlySet<string>,
  limit = 5
): Promise<Array<EntitatResumida & { score: number }>> {
  const query = asVector(nodeEmbedding);
  if (!query) return [];
  const withEmb = { embeddingAt: { not: null } };
  const sel = { id: true, embedding: true } as const;

  const candidates = (
    await Promise.all(
      ENLLAC_TIPUS.filter((t) => allowed.has(t)).map(async (tipus) => {
        let rows: Array<{ id: string; embedding: Prisma.JsonValue }> = [];
        switch (tipus) {
          case "INTERVENCIO": rows = await prisma.intervencio.findMany({ where: withEmb, select: sel }); break;
          case "PROPOSTA_RESOLUCIO": rows = await prisma.propostaResolucio.findMany({ where: withEmb, select: sel }); break;
          case "MUNICIPI_DECRET": rows = await prisma.municipiDecret.findMany({ where: withEmb, select: sel }); break;
          case "CONEIXEMENT": rows = await prisma.documentConeixement.findMany({ where: withEmb, select: sel }); break;
          case "POST_SOCIAL": rows = await prisma.postSocial.findMany({ where: { ...withEmb, enBaseConeixement: true }, select: sel }); break;
          case "MUNICIPI": break; // sense embeddings: els suggereix la fitxa IA (lib/drive-fitxa.ts)
          case "NOTICIA": break; // massa volum per escanejar: el vincle el crea "Desa a Drive" (premsa)
        }
        return rows
          .filter((r) => !exclude.has(entitatKey(tipus, r.id)))
          .map((r) => ({ item: { tipus, id: r.id }, embedding: r.embedding }));
      })
    )
  ).flat();

  const ranked = rankBySimilarity(query, candidates, { limit });
  const resolved = await resolveEntitats(ranked.map((r) => r.item));
  return ranked
    .map(({ item, score }) => {
      const e = resolved.get(entitatKey(item.tipus, item.id));
      return e ? { ...e, score } : null;
    })
    .filter((e): e is EntitatResumida & { score: number } => !!e);
}
