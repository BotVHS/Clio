/**
 * Grups municipals i regidors — validació i serialització. NOMÉS servidor.
 */
import { z } from "zod";
import type { MunicipiGrup, MunicipiRegidor } from "@prisma/client";
import { REGIDOR_ROLS, type GrupMunicipal, type Regidor, type RegidorRol } from "./municipi-grups";

const textOpcional = (max: number) => z.string().trim().max(max).nullable().optional().transform((v) => (v === undefined ? undefined : v || null));
const urlOpcional = z
  .string()
  .trim()
  .max(500)
  .refine((v) => !v || /^https:\/\//i.test(v), "Ha de ser una adreça https://")
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null));

export const grupSchema = z.object({
  nom: z.string().trim().min(1, "El nom és obligatori").max(150),
  sigles: textOpcional(30),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color no vàlid").optional(),
  govern: z.boolean().optional(),
  descripcio: textOpcional(5000),
  web: urlOpcional,
  ordre: z.number().int().min(0).max(10_000).optional(),
  actiu: z.boolean().optional(),
});

export const regidorSchema = z.object({
  nom: z.string().trim().min(1, "El nom és obligatori").max(150),
  grupId: z.string().max(40).nullable().optional(),
  rol: z.enum(REGIDOR_ROLS).optional(),
  carrec: textOpcional(200),
  portaveu: z.boolean().optional(),
  delegacions: textOpcional(2000),
  foto: urlOpcional,
  email: z.string().trim().max(200).email("Correu no vàlid").or(z.literal("")).nullable().optional().transform((v) => (v === undefined ? undefined : v || null)),
  actiu: z.boolean().optional(),
  ordre: z.number().int().min(0).max(10_000).optional(),
});

export function serialitzarGrup(g: MunicipiGrup): GrupMunicipal {
  return { id: g.id, nom: g.nom, sigles: g.sigles, color: g.color, govern: g.govern, descripcio: g.descripcio, web: g.web, ordre: g.ordre, actiu: g.actiu };
}

export function serialitzarRegidor(r: MunicipiRegidor): Regidor {
  return {
    id: r.id, grupId: r.grupId, nom: r.nom, rol: r.rol as RegidorRol, carrec: r.carrec, portaveu: r.portaveu,
    delegacions: r.delegacions, foto: r.foto, email: r.email, actiu: r.actiu, ordre: r.ordre,
  };
}
