/**
 * Validació (zod) de les entrades de la Base de Coneixement i del preparador de
 * mocions. Compartida per les rutes de l'API i les eines MCP.
 */

import { z } from "zod";
import {
  COMPLIMENTS_MOCIO,
  ORIGENS_MOCIO,
  RESULTATS_MOCIO,
  SENTITS_VOT,
  TIPUS_ESMENA,
  TIPUS_MOCIO,
  TIPUS_TEXT_CONEIXEMENT,
} from "./municipi-coneixement-api";
import { ESTATS_MOCIO, OPERACIONS_IA } from "./municipi-mocions-api";

const dataOpc = z.string().max(40).nullable().optional();
const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export const zVotacio = z
  .array(
    z.object({
      grupId: z.string().max(64).nullable().optional().transform((v) => v ?? null),
      grup: z.string().trim().min(1).max(120),
      sentit: z.enum(SENTITS_VOT),
      vots: z.number().int().min(0).max(100).nullable().optional().transform((v) => v ?? null),
    })
  )
  .max(40);

export const zEsmenes = z
  .array(
    z.object({
      grup: z.string().max(120),
      tipus: z.enum(TIPUS_ESMENA),
      punt: z.number().int().min(1).max(50).nullable().optional().transform((v) => v ?? null),
      text: z.string().trim().min(1).max(8000),
      acceptada: z.boolean().nullable().optional().transform((v) => v ?? null),
    })
  )
  .max(60);

export const zTextConeixement = z.object({
  titol: z.string().trim().min(1).max(300),
  tipus: z.enum(TIPUS_TEXT_CONEIXEMENT).optional(),
  tema: z.string().max(120).nullable().optional(),
  etiquetes: z.array(z.string().max(60)).max(30).optional(),
  descripcio: z.string().max(4000).nullable().optional(),
  font: z.string().max(1000).nullable().optional(),
  data: dataOpc,
  text: z.string().max(600_000).optional(),
});

export const zMocioArxiu = z.object({
  titol: z.string().trim().min(1).max(400),
  presentant: z.string().trim().min(1).max(200),
  tipus: z.enum(TIPUS_MOCIO).optional(),
  grupId: z.string().max(64).nullable().optional(),
  signants: z.string().max(500).nullable().optional(),
  adherits: z.array(z.string().max(200)).max(20).optional(),
  dataPresentacio: dataOpc,
  dataPle: dataOpc,
  tema: z.string().max(120).nullable().optional(),
  etiquetes: z.array(z.string().max(60)).max(30).optional(),
  origen: z.enum(ORIGENS_MOCIO).optional(),
  municipiOrigen: z.string().max(120).nullable().optional(),
  resultat: z.enum(RESULTATS_MOCIO).optional(),
  votacio: zVotacio.optional(),
  votacioPerPunts: z.boolean().optional(),
  esmenes: zEsmenes.optional(),
  resumDebat: z.string().max(20_000).nullable().optional(),
  posicionsGrups: z.record(z.string().max(120), z.string().max(4000)).optional(),
  compliment: z.enum(COMPLIMENTS_MOCIO).optional(),
  resum: z.string().max(4000).nullable().optional(),
  acords: z.array(z.string().max(6000)).max(40).optional(),
  enllac: z.string().max(1000).nullable().optional(),
  pleId: z.string().max(64).nullable().optional(),
  notes: z.string().max(20_000).nullable().optional(),
  seguiment: z.string().max(20_000).nullable().optional(),
  text: z.string().max(600_000).optional(),
});

export const zMocioCrear = z.object({
  titol: z.string().trim().min(1).max(400),
  objectiu: z.string().max(8000).nullable().optional(),
  tipus: z.enum(TIPUS_MOCIO).optional(),
  preparacioId: id.nullable().optional(),
  dataPle: dataOpc,
  tema: z.string().max(120).nullable().optional(),
  contextTextIds: z.array(id).max(200).optional(),
  contextMocioIds: z.array(id).max(200).optional(),
  desDeMocioArxiuId: id.nullable().optional(),
});

export const zMocioPatch = z.object({
  titol: z.string().trim().min(1).max(400).optional(),
  tipus: z.enum(TIPUS_MOCIO).optional(),
  estat: z.enum(ESTATS_MOCIO).optional(),
  objectiu: z.string().max(8000).nullable().optional(),
  instruccions: z.string().max(8000).nullable().optional(),
  justificacioUrgencia: z.string().max(8000).nullable().optional(),
  tema: z.string().max(120).nullable().optional(),
  ambits: z.array(z.string().max(80)).max(20).optional(),
  etiquetes: z.array(z.string().max(60)).max(30).optional(),
  signants: z.string().max(500).nullable().optional(),
  grupsConjunts: z.array(z.string().max(200)).max(15).optional(),
  numeroRegistre: z.string().max(100).nullable().optional(),
  preparacioId: id.nullable().optional(),
  dataPle: dataOpc,
  dataLimit: dataOpc,
  dataPresentacio: dataOpc,
  exposicioMotius: z.string().max(60_000).optional(),
  acords: z.array(z.string().max(6000)).max(30).optional(),
  trasllats: z.array(z.string().max(400)).max(20).optional(),
  notaVersio: z.string().max(500).nullable().optional(),
  resultat: z.enum(RESULTATS_MOCIO).nullable().optional(),
  votacio: zVotacio.optional(),
  esmenesRebudes: zEsmenes.optional(),
  notesDebat: z.string().max(20_000).nullable().optional(),
  contextTextIds: z.array(id).max(200).optional(),
  contextMocioIds: z.array(id).max(200).optional(),
  checklist: z.object({ index: z.number().int().min(0).max(100), feta: z.boolean() }).optional(),
});

export const zOperacioIA = z.object({
  operacio: z.enum(OPERACIONS_IA),
  instruccions: z.string().max(4000).nullable().optional(),
  minuts: z.number().int().min(1).max(60).nullable().optional(),
});

export const zConfigMocions = z.object({
  nomOficial: z.string().max(200).nullable().optional(),
  diesPresentacio: z.number().int().min(0).max(60).optional(),
  horesEsmenes: z.number().int().min(0).max(240).optional(),
  limitPerGrup: z.number().int().min(1).max(50).nullable().optional(),
  minutsIntervencio: z.number().int().min(1).max(60).optional(),
  formulaPresentacio: z.string().max(2000).nullable().optional(),
  trasllatsHabituals: z.array(z.string().max(300)).max(30).optional(),
  notesRom: z.string().max(20_000).nullable().optional(),
});
