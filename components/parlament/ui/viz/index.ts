/**
 * Visualitzacions de dades parlamentàries (capa de disseny del mòdul
 * Parlament). Components amb props tipades i independents de Prisma: cada
 * pàgina mapeja els seus models a aquests «view models».
 *
 * - tokens: tipologies (icona + color per prefix d'expedient), estats,
 *   resultats de votació, òrgans i publicacions (BOPC/DSPC/DOGC/BOE).
 * - format: xifres, dates, durades i temps relatiu en català; dies hàbils.
 * - fases: derivació pura de les fases de tramitació a partir dels tràmits.
 * - tramitacio: stepper de fases i historial de tràmits.
 * - iniciatives: radar (KPI, vistes desades, repartiment, llista densa).
 * - agenda: targeta de sessió, setmana, llista per dies i mini-calendari.
 * - sessio: ordre del dia amb resultats, línia de temps del vídeo i temps de paraula.
 * - comissio: capçalera amb composició i historial de sessions.
 * - sync: panell d'estat de les sincronitzacions.
 * - charts: sparkline, barra de vots, barres horitzontals, composició, anell.
 * - illustrations / skeletons: estats buits i de càrrega.
 *
 * Moviment: transicions curtes i `animate-pulse` només per a «en curs»,
 * sempre amb `motion-reduce:`.
 */

export * from "./tokens";
export * from "./format";
export * from "./fases";
export * from "./primitives";
export * from "./charts";
export * from "./illustrations";
export * from "./skeletons";
export * from "./tramitacio";
export * from "./iniciatives";
export * from "./agenda";
export * from "./sessio";
export * from "./comissio";
export * from "./sync";
