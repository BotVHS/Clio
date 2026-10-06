/**
 * Validació compartida de les excepcions de permisos (overrides). NOMÉS servidor.
 */

import { z } from "zod";
import type { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { actorDe, type ParlamentAccess } from "@/lib/parlament-espai-access";
import type { ParlamentAuditActor } from "@/lib/parlament-espai-audit";
import { ACCIO_PER_CLAU, FUNCIONALITAT_PER_CLAU, type Ambit, type NivellPermis } from "@/lib/parlament-permisos-contracte";
import { potAtorgarOverride, potGestionarMembre } from "@/lib/parlament-permisos-motor";
import { accionsDeMembre, type MembreMotorRow } from "@/lib/parlament-permisos-db";
import { ambitSchema, dataSchema,
  dataFinsSchema, nivellSchema, respostaEscalada, vigenciaValida } from "@/lib/parlament-permisos-rutes";

export const overrideSchema = z.object({
  clau: z.string().min(1).max(80),
  efecte: z.enum(["PERMET", "DENEGA"]),
  nivell: nivellSchema.nullable().optional(),
  ambit: ambitSchema,
  validDesde: dataSchema,
  validFins: dataFinsSchema,
  motiu: z.string().trim().max(300).nullable().optional(),
});

export interface OverrideValors {
  clau: string;
  efecte: "PERMET" | "DENEGA";
  nivell: string | null;
  ambit: Ambit | null;
  validDesde: Date | null;
  validFins: Date | null;
  motiu: string | null;
}

export function descriuOverride(o: Pick<OverrideValors, "clau" | "efecte" | "nivell" | "ambit" | "validDesde" | "validFins">): string {
  const amb = o.ambit ? ` [${[...(o.ambit.organs ?? []), ...(o.ambit.tipologies ?? [])].join("|")}]` : "";
  const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : "");
  const vig = o.validDesde || o.validFins ? ` (${d(o.validDesde)}..${d(o.validFins)})` : "";
  return `${o.efecte} ${o.clau}${o.nivell ? `:${o.nivell}` : ""}${amb}${vig}`;
}

/** Valida i aplica la guarda d'escalada. Retorna una resposta d'error o null. */
export async function validaOverride(
  perm: ParlamentAuditActor & { access: ParlamentAccess; session: { user: { id: string } } },
  req: NextRequest,
  membre: MembreMotorRow,
  o: OverrideValors
): Promise<Response | null> {
  const { access, session } = perm;
  const f = FUNCIONALITAT_PER_CLAU[o.clau];
  if (!f && !ACCIO_PER_CLAU[o.clau]) return errorResponse("Permís desconegut", "VALIDATION_ERROR", 400);
  if (o.nivell && (!f || !f.nivells.includes(o.nivell as NivellPermis))) return errorResponse("Nivell invàlid per a aquest permís", "VALIDATION_ERROR", 400);
  if (!vigenciaValida(o.validDesde, o.validFins)) return errorResponse("La data d'inici és posterior a la de fi", "VALIDATION_ERROR", 400);
  if (membre.userId === session.user.id && !access.clioAdmin && !access.master) {
    return errorResponse("No pots canviar els teus propis permisos", "FORBIDDEN", 403);
  }
  const actor = actorDe(access);
  if (!potGestionarMembre(actor, accionsDeMembre(membre, access.espai.actiu))) {
    return respostaEscalada(perm, req, "ParlamentMembre", { resourceId: membre.id, reason: "Membre amb més permisos que els de qui el modifica" }, "No pots modificar un membre amb permisos que tu no tens");
  }
  if (!potAtorgarOverride(actor, o)) {
    return respostaEscalada(perm, req, "ParlamentPermisOverride", { membreId: membre.id, clau: o.clau, reason: "Excepció amb permisos que l'autor no té" });
  }
  return null;
}
