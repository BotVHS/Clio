/**
 * Grups municipals i regidors — validació i serialització. NOMÉS servidor.
 */
import { z } from "zod";
import type { MunicipiGrup, MunicipiRegidor, MunicipiRegidorAdscripcio } from "@prisma/client";
import { REGIDOR_ROLS, type Adscripcio, type GrupMunicipal, type Regidor, type RegidorRol } from "./municipi-grups";

const dataIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data no vàlida (AAAA-MM-DD)");
/** "YYYY-MM-DD" → Date a les 00:00 UTC (els trams de l'historial comencen a l'inici del dia) */
export function diaUtc(d: string): Date {
  return new Date(`${d}T00:00:00Z`);
}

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
  /** «És el nostre grup»: només un per espai (en marcar-ne un, es desmarquen els altres) */
  propi: z.boolean().optional(),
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
  propi: z.boolean().optional(),
  delegacions: textOpcional(2000),
  foto: urlOpcional,
  email: z.string().trim().max(200).email("Correu no vàlid").or(z.literal("")).nullable().optional().transform((v) => (v === undefined ? undefined : v || null)),
  actiu: z.boolean().optional(),
  ordre: z.number().int().min(0).max(10_000).optional(),
  dataAlta: dataIso.nullable().optional(),
  dataBaixa: dataIso.nullable().optional(),
  motiuBaixa: textOpcional(500),
  substitueixId: z.string().max(40).nullable().optional(),
});

/** Converteix les dates "YYYY-MM-DD" del cos d'un regidor a Date per a Prisma. */
export function dadesRegidor<T extends { dataAlta?: string | null; dataBaixa?: string | null }>(d: T) {
  const { dataAlta, dataBaixa, ...resta } = d;
  return {
    ...resta,
    ...(dataAlta !== undefined ? { dataAlta: dataAlta ? diaUtc(dataAlta) : null } : {}),
    ...(dataBaixa !== undefined ? { dataBaixa: dataBaixa ? diaUtc(dataBaixa) : null } : {}),
  };
}

export const relleuSchema = z.object({
  data: dataIso,
  motiu: textOpcional(500),
  substitutId: z.string().max(40).nullable().optional(),
  substitut: regidorSchema.nullable().optional(),
  reatribuirAnteriors: z.boolean().optional(),
});

export const canviGrupSchema = z.object({
  data: dataIso,
  grupId: z.string().max(40).nullable(),
  noAdscrit: z.boolean().optional(),
  notes: textOpcional(500),
});

export const reatribuirSchema = z.object({ desDe: z.string().max(40), finsData: dataIso });

export const adscripcionsSchema = z.object({
  adscripcions: z
    .array(
      z.object({
        grupId: z.string().max(40).nullable(),
        tipus: z.enum(["GRUP", "NO_ADSCRIT", "SENSE_GRUP"]),
        desde: dataIso.nullable(),
        fins: dataIso.nullable(),
        notes: textOpcional(500),
      })
    )
    .max(50),
});

export function serialitzarGrup(g: MunicipiGrup): GrupMunicipal {
  return { id: g.id, nom: g.nom, sigles: g.sigles, color: g.color, govern: g.govern, propi: g.propi, descripcio: g.descripcio, web: g.web, ordre: g.ordre, actiu: g.actiu };
}

export function serialitzarAdscripcio(a: MunicipiRegidorAdscripcio): Adscripcio {
  return {
    id: a.id, grupId: a.grupId, tipus: a.tipus as Adscripcio["tipus"],
    desde: a.desde?.toISOString() ?? null, fins: a.fins?.toISOString() ?? null, notes: a.notes,
  };
}

export function serialitzarRegidor(r: MunicipiRegidor & { adscripcions?: MunicipiRegidorAdscripcio[] }): Regidor {
  return {
    id: r.id, grupId: r.grupId, nom: r.nom, rol: r.rol as RegidorRol, carrec: r.carrec, portaveu: r.portaveu,
    delegacions: r.delegacions, foto: r.foto, email: r.email, actiu: r.actiu, ordre: r.ordre,
    noAdscrit: r.noAdscrit, propi: r.propi, dataAlta: r.dataAlta?.toISOString() ?? null, dataBaixa: r.dataBaixa?.toISOString() ?? null,
    motiuBaixa: r.motiuBaixa, substitueixId: r.substitueixId,
    adscripcions: (r.adscripcions ?? [])
      .slice()
      .sort((a, b) => (a.desde?.getTime() ?? -Infinity) - (b.desde?.getTime() ?? -Infinity))
      .map(serialitzarAdscripcio),
  };
}

/** Include per llegir un regidor amb el seu historial. */
export const REGIDOR_INCLUDE = { adscripcions: true } as const;

// ─── Canvis al consistori ─────────────────────────────────────────────────────

import type { Prisma, PrismaClient } from "@prisma/client";
import { dataReferenciaPle, mapaDe } from "./municipi-grups";

type Tx = Prisma.TransactionClient | PrismaClient;

/**
 * Passa a `a` els torns assignats a `de` (per parlant i per segment) en tots els
 * plens de l'espai la data de referència dels quals és anterior a `abans`.
 */
export async function reatribuirTorns(tx: Tx, espaiId: string, de: string, a: string, abans: Date): Promise<{ plens: number; segments: number }> {
  const plens = await tx.municipiPle.findMany({
    where: { espaiId },
    select: { id: true, dataPle: true, periodeAny: true, periodeMes: true, parlantsRegidors: true, segmentsRegidors: true },
  });
  let nPlens = 0;
  let nSegments = 0;
  for (const p of plens) {
    const ref = dataReferenciaPle({ dataPle: p.dataPle?.toISOString() ?? null, periodeAny: p.periodeAny, periodeMes: p.periodeMes });
    if (!ref || ref.getTime() >= abans.getTime()) continue;
    const pr = mapaDe(p.parlantsRegidors);
    const sr = mapaDe(p.segmentsRegidors);
    let canvis = 0;
    for (const k of Object.keys(pr)) if (pr[k] === de) { pr[k] = a; canvis++; }
    for (const k of Object.keys(sr)) if (sr[k] === de) { sr[k] = a; canvis++; nSegments++; }
    if (!canvis) continue;
    nPlens++;
    await tx.municipiPle.update({
      where: { id: p.id },
      data: { parlantsRegidors: pr as Prisma.InputJsonValue, segmentsRegidors: sr as Prisma.InputJsonValue },
    });
  }
  return { plens: nPlens, segments: nSegments };
}

/**
 * Tanca a `data` el tram obert de l'historial del regidor. Si encara no té
 * historial, primer en crea el tram corresponent a la situació actual.
 */
export async function tancarTramActual(
  tx: Tx,
  r: { id: string; grupId: string | null; noAdscrit: boolean; dataAlta: Date | null },
  data: Date
): Promise<void> {
  const n = await tx.municipiRegidorAdscripcio.count({ where: { regidorId: r.id } });
  if (!n) {
    await tx.municipiRegidorAdscripcio.create({
      data: {
        regidorId: r.id,
        grupId: r.noAdscrit ? null : r.grupId,
        tipus: r.noAdscrit ? "NO_ADSCRIT" : r.grupId ? "GRUP" : "SENSE_GRUP",
        desde: r.dataAlta,
        fins: data,
      },
    });
    return;
  }
  await tx.municipiRegidorAdscripcio.updateMany({ where: { regidorId: r.id, fins: null }, data: { fins: data } });
}
