/**
 * Utilitats compartides de les rutes de permisos (rols, membres, overrides,
 * permisos efectius). NOMÉS servidor.
 */

import { z } from "zod";
import type { NextRequest } from "next/server";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { auditParlament, type ParlamentAuditActor } from "./parlament-espai-audit";
import { COLORS_ROL, NIVELLS, type Ambit } from "./parlament-permisos-contracte";
import { normalitzaAmbit } from "./parlament-permisos-motor";
import { MEMBRE_MOTOR_SELECT } from "./parlament-permisos-db";

// ─── Esquemes ────────────────────────────────────────────────────────────────

const codi = z.string().trim().min(1).max(40);

export const ambitSchema = z
  .object({ organs: z.array(codi).max(200).optional(), tipologies: z.array(codi).max(200).optional() })
  .strict()
  .nullable()
  .optional()
  .transform((a) => (a === undefined ? undefined : (normalitzaAmbit(a) as Ambit | null)));

function esquemaData(fiDelDia: boolean) {
  return z
    .string()
    .trim()
    .max(40)
    .refine((s) => s === "" || !Number.isNaN(new Date(s).getTime()), "Data invàlida")
    .nullable()
    .optional()
    .transform((s) => {
      if (s === undefined) return undefined;
      if (s === null || s === "") return null;
      // Una data sense hora com a final de vigència inclou tot aquell dia
      if (fiDelDia && /^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T23:59:59.999Z`);
      return new Date(s);
    });
}

export const dataSchema = esquemaData(false);
/** Final de vigència: "2026-12-31" inclou tot el dia 31 */
export const dataFinsSchema = esquemaData(true);

export const colorSchema = z.enum(COLORS_ROL as unknown as [string, ...string[]]).nullable().optional();

export const nivellSchema = z.enum(NIVELLS as unknown as [string, ...string[]]);

export const assignacioSchema = z.object({
  rolId: z.string().min(1).max(64),
  ambit: ambitSchema,
  validDesde: dataSchema,
  validFins: dataFinsSchema,
});

export type AssignacioParsed = z.infer<typeof assignacioSchema>;

/** Rang de vigència coherent (desde ≤ fins). */
export function vigenciaValida(desde: Date | null | undefined, fins: Date | null | undefined): boolean {
  return !desde || !fins || desde.getTime() <= fins.getTime();
}

// ─── Respostes ───────────────────────────────────────────────────────────────

/**
 * Bloqueig per escalada de privilegis: audita PRIVILEGE_ESCALATION_BLOCKED i
 * respon 403 amb code "ESCALADA".
 */
export async function respostaEscalada(
  actor: ParlamentAuditActor,
  req: NextRequest | null,
  resource: string,
  details: Record<string, unknown>,
  missatge = "No pots concedir permisos que tu mateix no tens"
): Promise<Response> {
  await auditParlament(actor, req, {
    action: "PRIVILEGE_ESCALATION_BLOCKED",
    resource,
    resourceId: typeof details.resourceId === "string" ? details.resourceId : null,
    details,
    outcome: "FAILURE",
    severity: "WARN",
  });
  return errorResponse(missatge, "ESCALADA", 403);
}

// ─── Càrregues ───────────────────────────────────────────────────────────────

export const MEMBRE_AMB_USUARI_SELECT = {
  ...MEMBRE_MOTOR_SELECT,
  user: { select: { id: true, name: true, email: true, active: true } },
} as const;

export async function carregaMembreAmbUsuari(espaiId: string, id: string) {
  return prisma.parlamentMembre.findFirst({ where: { id, espaiId }, select: MEMBRE_AMB_USUARI_SELECT });
}

export async function carregaMembresAmbUsuari(espaiId: string) {
  return prisma.parlamentMembre.findMany({
    where: { espaiId },
    select: MEMBRE_AMB_USUARI_SELECT,
    orderBy: { user: { name: "asc" } },
  });
}

/** Resum serialitzable de les assignacions (auditoria). */
export function resumAssignacions(llista: Array<{ rolNom: string; ambit?: Ambit | null; validDesde?: Date | string | null; validFins?: Date | string | null }>): string {
  return llista
    .map((a) => {
      const amb = a.ambit ? `[${[...(a.ambit.organs ?? []), ...(a.ambit.tipologies ?? [])].join("|")}]` : "";
      const d = (x: Date | string | null | undefined) => (x ? new Date(x).toISOString().slice(0, 10) : "");
      const vig = a.validDesde || a.validFins ? `(${d(a.validDesde)}..${d(a.validFins)})` : "";
      return `${a.rolNom}${amb}${vig}`;
    })
    .sort()
    .join(",");
}
