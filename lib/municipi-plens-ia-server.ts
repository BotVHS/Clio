/**
 * Anàlisi IA dels plens — quarantena, acceptació i compromisos. NOMÉS servidor.
 * Contracte i esquemes a lib/municipi-plens-ia.ts.
 */

import { Prisma, type MunicipiAnalisiProposta, type MunicipiCompromis } from "@prisma/client";
import { prisma } from "./prisma";
import { GRUP_NO_ADSCRIT, mapaDe } from "./municipi-grups";
import { aplicarCorreccions, previsualitzarCorreccions, type EstatTranscripcio } from "./municipi-plens-correccions";
import type { PleTranscripcio } from "./municipi-plens";
import {
  decidirVerificacio,
  errorsValidacio,
  idsDesconeguts,
  normalitzaMulti,
  recompteContingut,
  validarContingut,
  type AnalisiPle,
  type AnalisiMulti,
  type AnalisiMultiV2,
  type CompromisAfectat,
  type CorreccioTranscripcio,
  type EntradaSeguiment,
  type Verificacio,
  type Compromis,
  type EstatCompromis,
  type FaseAnalisi,
  type PropostaDetall,
  type PropostaResum,
  type Seguiment,
} from "./municipi-plens-ia";
import { calcularMultiEspai } from "./municipi-plens-multi-server";

export { multiVigent } from "./municipi-plens-multi-server";

export class AnalisiError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

// ─── Crear (des de l'MCP) ─────────────────────────────────────────────────────

export async function crearProposta(input: {
  espaiId: string;
  autorId: string;
  fase: FaseAnalisi;
  pleId?: string | null;
  contingut: unknown;
  model?: string | null;
  notes?: string | null;
  origen?: "MCP" | "MANUAL";
}): Promise<{ id: string; avisos: string[] }> {
  const v = validarContingut(input.fase, input.contingut, { nou: true });
  if (!v.success) {
    const v1 = input.fase === "MULTI" && (input.contingut as { versio?: unknown } | null)?.versio === 1;
    throw new AnalisiError(
      `El contingut no compleix l'esquema de la fase ${input.fase}${v1 ? " (la transversal s'ha d'enviar amb versio: 2; la v1 ja no s'accepta)" : ""}:\n${errorsValidacio(v.error)}`
    );
  }

  if (input.fase === "PLE" || input.fase === "TRANSCRIPCIO") {
    if (!input.pleId) throw new AnalisiError(`La fase ${input.fase} requereix pleId`);
    const ple = await prisma.municipiPle.findFirst({ where: { id: input.pleId, espaiId: input.espaiId }, select: { estat: true } });
    if (!ple) throw new AnalisiError("Ple no trobat en aquest municipi", 404);
    if (ple.estat !== "COMPLETAT") throw new AnalisiError("El ple encara no té la transcripció completada");
  }

  const [grups, regidors, plens, compromisos] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId: input.espaiId }, select: { id: true } }),
    prisma.municipiRegidor.findMany({ where: { espaiId: input.espaiId }, select: { id: true } }),
    prisma.municipiPle.findMany({ where: { espaiId: input.espaiId }, select: { id: true } }),
    prisma.municipiCompromis.findMany({ where: { espaiId: input.espaiId }, select: { id: true, numero: true, estat: true } }),
  ]);
  const avisos = idsDesconeguts(v.data, {
    // El pseudogrup dels no adscrits és vàlid (és el que dona la composició del ple)
    grups: new Set([...grups.map((g) => g.id), GRUP_NO_ADSCRIT]),
    regidors: new Set(regidors.map((r) => r.id)),
    plens: new Set(plens.map((p) => p.id)),
    compromisos: new Set(compromisos.map((c) => c.id)),
  });

  if (input.fase === "MULTI") avisos.push(...(await avisosMulti(input.espaiId, v.data as AnalisiMultiV2, compromisos)));

  if (input.fase === "TRANSCRIPCIO") {
    // Regidors citats a les correccions + problemes detectats (segments inexistents...)
    const c = v.data as CorreccioTranscripcio;
    const regIds = new Set(regidors.map((r) => r.id));
    for (const k of c.correccions) {
      const r = "regidorIdSegon" in k ? k.regidorIdSegon : "regidorId" in k ? k.regidorId : undefined;
      if (r && !regIds.has(r)) avisos.push(`Regidor desconegut: ${r}`);
      if (k.tipus === "DIVIDIR" && k.regidorIdPrimer && !regIds.has(k.regidorIdPrimer)) avisos.push(`Regidor desconegut: ${k.regidorIdPrimer}`);
    }
    const estat = await estatTranscripcio(input.pleId!);
    if (!estat) throw new AnalisiError("El ple no té transcripció");
    for (const canvi of previsualitzarCorreccions(estat, c.correccions)) if (canvi.avis) avisos.push(canvi.avis);
  }

  const p = await prisma.municipiAnalisiProposta.create({
    data: {
      espaiId: input.espaiId,
      fase: input.fase,
      pleId: input.fase === "PLE" || input.fase === "TRANSCRIPCIO" ? input.pleId! : null,
      contingut: v.data as Prisma.InputJsonValue,
      model: input.model?.slice(0, 100) || null,
      notes: input.notes?.slice(0, 4000) || null,
      avisos: avisos.length ? (Array.from(new Set(avisos)).slice(0, 100) as Prisma.InputJsonValue) : Prisma.DbNull,
      origen: input.origen ?? "MCP",
      autorId: input.autorId,
    },
  });
  return { id: p.id, avisos };
}

/** Avisos de coherència d'una transversal v2 (no bloquegen: els revisa l'administrador). */
async function avisosMulti(espaiId: string, c: AnalisiMultiV2, compromisos: Array<{ id: string; numero: number; estat: string }>): Promise<string[]> {
  const avisos: string[] = [];
  const perId = new Map(compromisos.map((k) => [k.id, k]));
  for (const ver of c.verificacionsCompromisos) {
    const k = perId.get(ver.compromisId);
    if (k && (k.estat === "COMPLERT" || k.estat === "DESCARTAT") && k.estat !== ver.estat) {
      avisos.push(`El compromís #${String(k.numero).padStart(3, "0")} ja consta com a ${k.estat}: la verificació el passaria a ${ver.estat}`);
    }
  }
  const cobertura = new Set(c.pleIds);
  const fora = c.base.pleIdsNous.filter((p) => !cobertura.has(p));
  if (fora.length) avisos.push(`base.pleIdsNous inclou plens que no són a pleIds: ${fora.slice(0, 10).join(", ")}`);
  const vigent = await prisma.municipiAnalisiProposta.findFirst({
    where: { espaiId, fase: "MULTI", estat: "ACCEPTADA" },
    orderBy: { revisatAt: "desc" },
    select: { id: true, contingut: true },
  });
  if ((vigent?.id ?? null) !== c.base.propostaIdAnterior) {
    avisos.push(
      vigent
        ? `La transversal diu que parteix de ${c.base.propostaIdAnterior ?? "zero"}, però la vigent és ${vigent.id}: comprova que no es perdin plens, indicadors ni sèries.`
        : `La transversal diu que parteix de ${c.base.propostaIdAnterior}, però encara no n'hi ha cap de vigent.`
    );
  }
  if (vigent) {
    const anterior = normalitzaMulti(vigent.contingut)?.analisi;
    const perduts = (anterior?.pleIds ?? []).filter((p) => !cobertura.has(p));
    if (perduts.length) avisos.push(`${perduts.length === 1 ? "1 ple" : `${perduts.length} plens`} de la transversal vigent no hi són: ${perduts.slice(0, 10).join(", ")}`);
    const claus = new Set(c.kpis.map((k) => k.clau));
    const kpisPerduts = (anterior?.kpis ?? []).filter((k) => !claus.has(k.clau)).map((k) => k.clau);
    if (kpisPerduts.length) avisos.push(`Indicadors de la versió vigent que desapareixen: ${kpisPerduts.slice(0, 10).join(", ")}`);
  }
  return avisos;
}

async function estatTranscripcio(pleId: string, tx: Prisma.TransactionClient | typeof prisma = prisma): Promise<EstatTranscripcio | null> {
  const ple = await tx.municipiPle.findUnique({ where: { id: pleId }, select: { transcripcio: true, parlantsRegidors: true, segmentsRegidors: true } });
  const t = ple?.transcripcio as unknown as PleTranscripcio | null;
  if (!t?.segments?.length) return null;
  return { transcripcio: t, parlantsRegidors: mapaDe(ple!.parlantsRegidors), segmentsRegidors: mapaDe(ple!.segmentsRegidors) };
}

// ─── Serialització ────────────────────────────────────────────────────────────

type PropostaRow = MunicipiAnalisiProposta & {
  ple: { titol: string | null } | null;
  autor: { id: string; name: string } | null;
  revisatPer: { id: string; name: string } | null;
};

export const PROPOSTA_INCLUDE = {
  ple: { select: { titol: true } },
  autor: { select: { id: true, name: true } },
  revisatPer: { select: { id: true, name: true } },
} as const;

export function serialitzarProposta(p: PropostaRow): PropostaResum {
  return {
    id: p.id,
    fase: p.fase as FaseAnalisi,
    estat: p.estat as PropostaResum["estat"],
    pleId: p.pleId,
    pleTitol: p.ple?.titol ?? null,
    model: p.model,
    notes: p.notes,
    avisos: Array.isArray(p.avisos) ? (p.avisos as string[]) : [],
    autor: p.autor,
    revisatPer: p.revisatPer,
    revisatAt: p.revisatAt?.toISOString() ?? null,
    motiuRebuig: p.motiuRebuig,
    createdAt: p.createdAt.toISOString(),
    recompte: recompteContingut(p.fase as FaseAnalisi, p.contingut),
  };
}

export async function detallProposta(espaiId: string, id: string): Promise<PropostaDetall | null> {
  const p = await prisma.municipiAnalisiProposta.findFirst({ where: { id, espaiId }, include: PROPOSTA_INCLUDE });
  if (!p) return null;
  let analisiVigent: AnalisiPle | null = null;
  if (p.fase === "PLE" && p.pleId) {
    const ple = await prisma.municipiPle.findUnique({ where: { id: p.pleId }, select: { analisi: true } });
    analisiVigent = (ple?.analisi as unknown as AnalisiPle | null) ?? null;
  }
  let previsualitzacio: PropostaDetall["previsualitzacio"] = null;
  if (p.fase === "TRANSCRIPCIO" && p.pleId) {
    const v = validarContingut("TRANSCRIPCIO", p.contingut);
    const estat = await estatTranscripcio(p.pleId);
    if (v.success && estat) previsualitzacio = previsualitzarCorreccions(estat, (v.data as CorreccioTranscripcio).correccions);
  }
  let compromisosAfectats: CompromisAfectat[] | undefined;
  if (p.fase === "MULTI" || p.fase === "SEGUIMENT") {
    const verificacions = verificacionsDe(p.fase, p.contingut);
    const ids = Array.from(new Set(verificacions.map((x) => x.compromisId)));
    const ks = ids.length ? await prisma.municipiCompromis.findMany({ where: { espaiId, id: { in: ids } }, select: { id: true, numero: true, text: true, estat: true, seguiment: true } }) : [];
    const perId = new Map(ks.map((k) => [k.id, k]));
    compromisosAfectats = [];
    for (const ver of verificacions) {
      const k = perId.get(ver.compromisId);
      if (!k) continue;
      // Si la proposta ja s'ha acceptat, l'historial ja la conté: es mostra la decisió original
      const d = decidirVerificacio(k, ver, p.createdAt);
      compromisosAfectats.push({
        id: k.id, numero: k.numero, text: k.text, estatActual: k.estat as EstatCompromis, estatNou: ver.estat,
        conflicteManual: d.conflicteManual, accio: d.accio,
      });
    }
  }
  return { ...serialitzarProposta(p), contingut: p.contingut as unknown as PropostaDetall["contingut"], analisiVigent, previsualitzacio, compromisosAfectats };
}

/** Verificacions de compromisos d'una proposta (SEGUIMENT o MULTI v2). */
function verificacionsDe(fase: string, contingut: unknown): Verificacio[] {
  const v = validarContingut(fase as FaseAnalisi, contingut);
  if (!v.success) return [];
  if (fase === "SEGUIMENT") return (v.data as Seguiment).verificacions;
  if (fase === "MULTI") {
    const c = v.data as AnalisiMulti;
    return c.versio === 2 ? c.verificacionsCompromisos : [];
  }
  return [];
}

export function serialitzarCompromis(c: MunicipiCompromis & { ple: { titol: string | null; dataPle: Date | null } }): Compromis {
  return {
    id: c.id,
    numero: c.numero,
    pleId: c.pleId,
    pleTitol: c.ple.titol,
    text: c.text,
    autorRegidorId: c.autorRegidorId,
    grupId: c.grupId,
    tema: c.tema,
    tipus: c.tipus as Compromis["tipus"],
    dataCompromis: c.ple.dataPle?.toISOString() ?? null,
    dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null,
    inici: c.inici,
    cita: c.cita,
    estat: c.estat as EstatCompromis,
    seguiment: Array.isArray(c.seguiment) ? (c.seguiment as unknown as Compromis["seguiment"]) : [],
    createdAt: c.createdAt.toISOString(),
  };
}

export const COMPROMIS_INCLUDE = { ple: { select: { titol: true, dataPle: true } } } as const;

// ─── Acceptar / rebutjar ──────────────────────────────────────────────────────

function textNorm(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Aplica verificacions de compromisos (fase SEGUIMENT o `verificacionsCompromisos`
 * d'una transversal): cada una s'afegeix a l'historial del compromís amb
 * origen IA, la proposta i la fase. Idempotent (no repeteix una entrada
 * idèntica a la darrera) i respecta les decisions humanes: si la darrera
 * entrada és MANUAL i posterior a la proposta, queda a l'historial però
 * l'estat no canvia. Vegeu decidirVerificacio (lib/municipi-plens-ia.ts).
 */
export async function aplicarVerificacions(
  tx: Prisma.TransactionClient,
  espaiId: string,
  verificacions: Verificacio[],
  ctx: { propostaId: string; fase: FaseAnalisi; propostaCreatedAt: Date }
): Promise<{ aplicades: number; nomesHistorial: number; omeses: number; noTrobats: number }> {
  const r = { aplicades: 0, nomesHistorial: 0, omeses: 0, noTrobats: 0 };
  for (const ver of verificacions) {
    const k = await tx.municipiCompromis.findFirst({ where: { id: ver.compromisId, espaiId } });
    if (!k) {
      r.noTrobats++;
      continue;
    }
    const d = decidirVerificacio(k, ver, ctx.propostaCreatedAt);
    if (d.accio === "OMET") {
      r.omeses++;
      continue;
    }
    const seguiment = Array.isArray(k.seguiment) ? (k.seguiment as unknown[]) : [];
    const entrada: EntradaSeguiment = {
      data: new Date().toISOString(), estat: ver.estat, nota: ver.nota, pleId: ver.pleId ?? null, inici: ver.inici ?? null, cita: ver.cita ?? null,
      origen: "IA", autor: null, propostaId: ctx.propostaId, fase: ctx.fase,
    };
    seguiment.push(entrada);
    await tx.municipiCompromis.update({
      where: { id: k.id },
      data: { ...(d.accio === "APLICA" ? { estat: ver.estat } : {}), seguiment: seguiment as Prisma.InputJsonValue },
    });
    if (d.accio === "APLICA") r.aplicades++;
    else r.nomesHistorial++;
  }
  return r;
}

export async function acceptarProposta(espaiId: string, id: string, revisorId: string): Promise<void> {
  const fase = await prisma.$transaction(async (tx) => {
    const p = await tx.municipiAnalisiProposta.findFirst({ where: { id, espaiId } });
    if (!p) throw new AnalisiError("Proposta no trobada", 404);
    if (p.estat !== "PENDENT") throw new AnalisiError("Aquesta proposta ja s'ha revisat", 409);
    const fase = p.fase as FaseAnalisi;
    // Revalida (l'esquema pot haver canviat des que es va enviar)
    const v = validarContingut(fase, p.contingut);
    if (!v.success) throw new AnalisiError(`El contingut ja no és vàlid:\n${errorsValidacio(v.error)}`);

    if (fase === "PLE" && p.pleId) {
      const c = v.data as AnalisiPle;
      const ple = await tx.municipiPle.findUniqueOrThrow({ where: { id: p.pleId }, select: { id: true } });
      await tx.municipiAnalisiProposta.updateMany({
        where: { espaiId, pleId: ple.id, fase: "PLE", estat: "ACCEPTADA" },
        data: { estat: "SUBSTITUIDA" },
      });
      await tx.municipiPle.update({ where: { id: ple.id }, data: { analisi: c as unknown as Prisma.InputJsonValue, analisiAt: new Date() } });

      // Compromisos nous (sense duplicar els que ja consten d'aquest ple)
      const existents = await tx.municipiCompromis.findMany({ where: { espaiId, pleId: ple.id }, select: { text: true } });
      const vistos = new Set(existents.map((e) => textNorm(e.text)));
      const max = await tx.municipiCompromis.aggregate({ where: { espaiId }, _max: { numero: true } });
      let numero = max._max.numero ?? 0;
      for (const k of c.compromisos) {
        if (vistos.has(textNorm(k.text))) continue;
        vistos.add(textNorm(k.text));
        await tx.municipiCompromis.create({
          data: {
            espaiId, pleId: ple.id, propostaId: p.id, numero: ++numero, text: k.text,
            autorRegidorId: k.autorRegidorId ?? null, grupId: k.grupId ?? null, tema: k.tema ?? null, tipus: k.tipus,
            dataPrevista: k.dataPrevista ? new Date(`${k.dataPrevista}T12:00:00Z`) : null,
            inici: k.inici ?? null, cita: k.cita ?? null,
          },
        });
      }
    } else if (fase === "TRANSCRIPCIO" && p.pleId) {
      const c = v.data as CorreccioTranscripcio;
      const estat = await estatTranscripcio(p.pleId, tx);
      if (!estat) throw new AnalisiError("El ple ja no té transcripció");
      let nou: EstatTranscripcio;
      try {
        nou = aplicarCorreccions(estat, c.correccions);
      } catch (e) {
        throw new AnalisiError(`No es poden aplicar les correccions: ${e instanceof Error ? e.message : String(e)}`, 409);
      }
      // L'original no es perd: s'arxiva amb les seves assignacions
      const actual = await tx.municipiPle.findUniqueOrThrow({ where: { id: p.pleId }, select: { transcripcio: true, parlants: true, parlantsRegidors: true, segmentsRegidors: true } });
      await tx.municipiPleArxiu.create({
        data: {
          pleId: p.pleId,
          transcripcio: actual.transcripcio as Prisma.InputJsonValue,
          parlants: (actual.parlants ?? undefined) as Prisma.InputJsonValue | undefined,
          parlantsRegidors: (actual.parlantsRegidors ?? undefined) as Prisma.InputJsonValue | undefined,
          segmentsRegidors: (actual.segmentsRegidors ?? undefined) as Prisma.InputJsonValue | undefined,
          motiu: "Correcció IA (abans d'aplicar-la)",
        },
      });
      await tx.municipiPle.update({
        where: { id: p.pleId },
        data: {
          transcripcio: nou.transcripcio as unknown as Prisma.InputJsonValue,
          parlantsRegidors: nou.parlantsRegidors as Prisma.InputJsonValue,
          segmentsRegidors: nou.segmentsRegidors as Prisma.InputJsonValue,
          numSegments: nou.transcripcio.segments.length,
          // Força refer l'índex de la Cerca Global
          indexAt: null,
        },
      });
    } else if (fase === "MULTI") {
      // L'anterior queda com a versió (SUBSTITUIDA) a l'historial de la transversal
      await tx.municipiAnalisiProposta.updateMany({ where: { espaiId, fase: "MULTI", estat: "ACCEPTADA" }, data: { estat: "SUBSTITUIDA" } });
      const c = v.data as AnalisiMulti;
      if (c.versio === 2 && c.verificacionsCompromisos.length) {
        await aplicarVerificacions(tx, espaiId, c.verificacionsCompromisos, { propostaId: p.id, fase, propostaCreatedAt: p.createdAt });
      }
    } else if (fase === "SEGUIMENT") {
      const c = v.data as Seguiment;
      await aplicarVerificacions(tx, espaiId, c.verificacions, { propostaId: p.id, fase, propostaCreatedAt: p.createdAt });
    }

    await tx.municipiAnalisiProposta.update({ where: { id: p.id }, data: { estat: "ACCEPTADA", revisatPerId: revisorId, revisatAt: new Date() } });
    return fase;
  }, { timeout: 30_000 });

  if (fase === "MULTI") {
    // Congela els indicadors de Clio d'aquesta versió (fora de la transacció: llegeix
    // les transcripcions). Si falla, la transversal ja és vigent i el càlcul en directe hi és igualment.
    try {
      const calculat = await calcularMultiEspai(espaiId);
      await prisma.municipiAnalisiProposta.update({ where: { id }, data: { calculat: calculat as unknown as Prisma.InputJsonValue } });
    } catch (e) {
      console.error("[plens-ia] No s'han pogut congelar els indicadors de la transversal", e);
    }
  }
}

export async function rebutjarProposta(espaiId: string, id: string, revisorId: string, motiu: string): Promise<void> {
  const r = await prisma.municipiAnalisiProposta.updateMany({
    where: { id, espaiId, estat: "PENDENT" },
    data: { estat: "REBUTJADA", revisatPerId: revisorId, revisatAt: new Date(), motiuRebuig: motiu.slice(0, 2000) },
  });
  if (!r.count) throw new AnalisiError("Proposta no trobada o ja revisada", 409);
}
