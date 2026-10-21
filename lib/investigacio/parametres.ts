/** Paràmetres d'una investigació i d'un rastreig (compartit client/servidor) */

import { z } from "zod";

export const MAX_NODES_ABSOLUT = 5000;

export const zParametres = z.object({
  /** 1 actuals · 0 només antigues · 2 totes */
  activo: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(2),
  /** 1 consellers o administradors · 2 qualsevol · 0 només apoderats */
  vinculacion: z.union([z.literal(0), z.literal(1), z.literal(2)]).default(1),
  /** Nivells a explorar des de l'origen; null = il·limitat (fins al màxim de nodes) */
  profunditat: z.number().int().min(1).max(50).nullable().default(3),
  maxNodes: z.number().int().min(10).max(MAX_NODES_ABSOLUT).default(1500),
  /** Descarregar la fitxa de cada empresa (CIF, adreça, capital, objecte social, actes recents) */
  fitxes: z.boolean().default(true),
  /** Descarregar també la fitxa de cada persona (comptadors de càrrecs) */
  fitxesPersones: z.boolean().default(false),
  /** Descarregar l'historial complet de càrrecs (dates d'inici) de cada empresa, fins a 5 pàgines */
  carrecsComplets: z.boolean().default(false),
});

export type ParametresInvestigacio = z.infer<typeof zParametres>;

export const PARAMETRES_DEFECTE: ParametresInvestigacio = zParametres.parse({});

export function llegeixParametres(v: unknown): ParametresInvestigacio {
  const r = zParametres.safeParse(v ?? {});
  return r.success ? r.data : PARAMETRES_DEFECTE;
}
