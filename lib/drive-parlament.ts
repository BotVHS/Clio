/**
 * Vincles suggerits automàticament entre documents del Drive i registres
 * parlamentaris de Clio (NOMÉS servidor).
 *
 * Després del processament IA (hook a lib/drive-suggeriments.ts) i quan es
 * desa el número de tram d'un tràmit (lib/drive-tramit.ts), s'extreuen les
 * referències del text (lib/parlament-refs.ts) i es busquen:
 *  - Intervencions: `tags` conté el número d'expedient (tram) → hasSome.
 *  - Propostes de resolució: `numero` (referència o tram) o
 *    `estructura.tramRelacionat`.
 * Les coincidències es desen com a DriveEnllac amb `suggerit = true` (sense
 * autor). Acceptar = posar-lo a false; rebutjar = esborrar-lo. La visibilitat
 * per usuari es filtra en llegir-los (permís del mòdul, com la resta de vincles).
 */

import type { DriveEnllacTipus } from "@prisma/client";
import { prisma } from "./prisma";
import { logger } from "./logger";
import { extractParlamentRefs, normalizeRegistre, type ParlamentRefs } from "./parlament-refs";

/** Màxim de suggeriments per tipus d'entitat i document */
const MAX_PER_TIPUS = 10;

export interface EntitatsPerRefs {
  intervencions: string[];
  propostes: string[];
}

export async function findEntitatsPerRefs(refs: Pick<ParlamentRefs, "trams" | "registres">): Promise<EntitatsPerRefs> {
  const trams = Array.from(new Set(refs.trams)).slice(0, 50);
  const codes = Array.from(new Set(refs.registres.map((r) => normalizeRegistre(r)).filter((r): r is string => !!r))).slice(0, 50);
  if (!trams.length && !codes.length) return { intervencions: [], propostes: [] };

  const [intervencions, propostes] = await Promise.all([
    trams.length
      ? prisma.intervencio.findMany({
          where: { tags: { hasSome: trams } },
          orderBy: { data: "desc" },
          take: MAX_PER_TIPUS,
          select: { id: true },
        })
      : Promise.resolve([] as Array<{ id: string }>),
    prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "PropostaResolucio"
      WHERE (numero IS NOT NULL AND (
              substring(numero from '\\d{3}-\\d{5}/\\d{2}') = ANY(${trams}::text[])
              OR upper(regexp_replace(numero, '\\s', '', 'g')) = ANY(${codes}::text[])
            ))
         OR substring(estructura->>'tramRelacionat' from '\\d{3}-\\d{5}/\\d{2}') = ANY(${trams}::text[])
      ORDER BY data DESC
      LIMIT ${MAX_PER_TIPUS}
    `,
  ]);
  return { intervencions: intervencions.map((r) => r.id), propostes: propostes.map((r) => r.id) };
}

/**
 * Crea els vincles suggerits (els que ja existeixen, acceptats o suggerits,
 * no es toquen). Retorna quants se n'han creat.
 */
export async function crearEnllacosSuggerits(nodeId: string, entitats: EntitatsPerRefs): Promise<number> {
  const data: Array<{ nodeId: string; entitatTipus: DriveEnllacTipus; entitatId: string; suggerit: boolean }> = [
    ...entitats.intervencions.map((id) => ({ nodeId, entitatTipus: "INTERVENCIO" as const, entitatId: id, suggerit: true })),
    ...entitats.propostes.map((id) => ({ nodeId, entitatTipus: "PROPOSTA_RESOLUCIO" as const, entitatId: id, suggerit: true })),
  ];
  if (!data.length) return 0;
  const res = await prisma.driveEnllac.createMany({ data, skipDuplicates: true });
  return res.count;
}

/**
 * Punt d'entrada: extreu referències del text del node (i del seu tràmit, si
 * en té) i desa els vincles suggerits. Mai llença (només registra l'error).
 */
export async function suggerirEnllacosParlament(nodeId: string): Promise<number> {
  try {
    const node = await prisma.driveNode.findUnique({
      where: { id: nodeId },
      select: {
        nom: true, tipus: true, eliminat: true, textExtret: true,
        tramit: { select: { numTram: true, numRegistre: true } },
      },
    });
    if (!node || node.eliminat || node.tipus !== "FITXER") return 0;
    const refs = extractParlamentRefs([node.nom, node.textExtret].filter(Boolean).join("\n"));
    if (node.tramit?.numTram) refs.trams.push(node.tramit.numTram);
    if (node.tramit?.numRegistre) refs.registres.push(node.tramit.numRegistre);
    if (!refs.trams.length && !refs.registres.length) return 0;
    const entitats = await findEntitatsPerRefs(refs);
    return await crearEnllacosSuggerits(nodeId, entitats);
  } catch (err) {
    logger.warn({ err, nodeId }, "[drive-parlament] Error suggerint vincles per referències");
    return 0;
  }
}

