/**
 * Anàlisi IA de les sessions del Parlament — quarantena, acceptació,
 * compromisos i transversal. NOMÉS servidor. Contracte i esquemes a
 * lib/parlament-plens-ia.ts; feines de fons a lib/parlament-plens-ia-worker.ts.
 */

import { Prisma, type ParlamentAnalisiProposta, type ParlamentCompromis } from "@prisma/client";
import { prisma } from "./prisma";
import {
  decidirVerificacio,
  normalitzaContingut,
  recompteContingut,
  refsDesconegudes,
  textNorm,
  validarContingut,
  errorsValidacio,
  type AnalisiMulti,
  type AnalisiSessio,
  type Compromis,
  type CompromisAfectat,
  type ContextNormalitzacio,
  type EntradaSeguiment,
  type EstatCompromis,
  type FaseAnalisi,
  type MetriquesSessio,
  type OrigenProposta,
  type PropostaDetall,
  type PropostaResum,
  type RefsConegudes,
  type Seguiment,
  type Verificacio,
} from "./parlament-plens-ia";
import { calculaMulti, type CalculMulti } from "./parlament-plens-multi-calc";

export class AnalisiError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

// ─── Crear ────────────────────────────────────────────────────────────────────

/** Referències conegudes a l'espai (grups, persones, sessions, compromisos). */
export async function refsEspai(espaiId: string, extra?: Partial<RefsConegudes>): Promise<RefsConegudes> {
  const [grups, dips, sessions, compromisos] = await Promise.all([
    prisma.parlamentGrup.findMany({ where: { espaiId }, select: { codi: true } }),
    prisma.parlamentDiputat.findMany({ where: { espaiId }, select: { codi: true } }),
    prisma.parlamentSessio.findMany({ where: { espaiId }, select: { id: true } }),
    prisma.parlamentCompromis.findMany({ where: { espaiId }, select: { id: true } }),
  ]);
  const persones = new Set(dips.map((d) => d.codi));
  extra?.persones?.forEach((p) => persones.add(p));
  return {
    grups: new Set(grups.map((g) => g.codi)),
    persones,
    sessions: new Set(sessions.map((s) => s.id)),
    compromisos: new Set(compromisos.map((c) => c.id)),
    punts: extra?.punts,
    segments: extra?.segments,
    fonts: extra?.fonts,
    personesNomLliures: !extra?.persones,
  };
}

/**
 * Crea una proposta en quarantena. El contingut passa pel normalitzador
 * tolerant (amb el context del dossier, si n'hi ha) i les referències
 * desconegudes queden com a avisos.
 */
export async function crearProposta(input: {
  espaiId: string;
  fase: FaseAnalisi;
  sessioId?: string | null;
  contingut: unknown;
  origen: OrigenProposta;
  autorId?: string | null;
  model?: string | null;
  notes?: string | null;
  font?: string | null;
  calculat?: unknown;
  ctx?: ContextNormalitzacio;
  refs?: Partial<RefsConegudes>;
}): Promise<{ id: string; avisos: string[] }> {
  const n = normalitzaContingut(input.fase, input.contingut, input.ctx ?? {});
  if (!n.ok) throw new AnalisiError(`El contingut no compleix l'esquema de la fase ${input.fase}:\n${n.errors}`);
  if (input.fase === "SESSIO") {
    if (!input.sessioId) throw new AnalisiError("La fase SESSIO requereix sessioId");
    const s = await prisma.parlamentSessio.findFirst({ where: { id: input.sessioId, espaiId: input.espaiId }, select: { id: true } });
    if (!s) throw new AnalisiError("Sessió no trobada en aquest espai", 404);
  }
  const refs = await refsEspai(input.espaiId, input.refs);
  const avisos = [...n.avisos, ...refsDesconegudes(n.data, refs)];
  if (input.fase === "MULTI") {
    const m = n.data as AnalisiMulti;
    for (const v of m.verificacionsCompromisos) {
      if (!refs.compromisos?.has(v.compromisId)) continue;
      const k = await prisma.parlamentCompromis.findUnique({ where: { id: v.compromisId }, select: { numero: true, estat: true } });
      if (k && (k.estat === "COMPLERT" || k.estat === "DESCARTAT") && k.estat !== v.estat) {
        avisos.push(`El compromís #${String(k.numero).padStart(3, "0")} ja consta com a ${k.estat}: la verificació el passaria a ${v.estat}`);
      }
    }
  }
  const p = await prisma.parlamentAnalisiProposta.create({
    data: {
      espaiId: input.espaiId,
      fase: input.fase,
      sessioId: input.fase === "SESSIO" ? input.sessioId! : null,
      contingut: n.data as Prisma.InputJsonValue,
      model: input.model?.slice(0, 100) || null,
      notes: input.notes?.slice(0, 4000) || null,
      avisos: avisos.length ? (Array.from(new Set(avisos)).slice(0, 100) as Prisma.InputJsonValue) : Prisma.DbNull,
      origen: input.origen,
      font: input.font ?? null,
      autorId: input.autorId ?? null,
      calculat: input.calculat ? (input.calculat as Prisma.InputJsonValue) : Prisma.DbNull,
    },
  });
  return { id: p.id, avisos };
}

// ─── Serialització ────────────────────────────────────────────────────────────

const SESSIO_SELECT = { select: { id: true, organCodi: true, organNom: true, numSessio: true, data: true } } as const;
export const PROPOSTA_INCLUDE = { sessio: SESSIO_SELECT } as const;
type PropostaRow = ParlamentAnalisiProposta & { sessio: { id: string; organCodi: string; organNom: string; numSessio: string | null; data: Date } | null };

const sessioDTO = (s: { id: string; organCodi: string; organNom: string; numSessio: string | null; data: Date }) => ({ ...s, data: s.data.toISOString() });

export function serialitzarProposta(p: PropostaRow): PropostaResum {
  return {
    id: p.id,
    fase: p.fase as FaseAnalisi,
    estat: p.estat as PropostaResum["estat"],
    origen: p.origen as OrigenProposta,
    sessioId: p.sessioId,
    sessio: p.sessio ? sessioDTO(p.sessio) : null,
    model: p.model,
    font: p.font,
    notes: p.notes,
    avisos: Array.isArray(p.avisos) ? (p.avisos as string[]) : [],
    autorId: p.autorId,
    revisatPerId: p.revisatPerId,
    revisatAt: p.revisatAt?.toISOString() ?? null,
    motiuRebuig: p.motiuRebuig,
    createdAt: p.createdAt.toISOString(),
    recompte: recompteContingut(p.fase as FaseAnalisi, p.contingut),
  };
}

function verificacionsDe(fase: string, contingut: unknown): Verificacio[] {
  if (fase !== "SEGUIMENT" && fase !== "MULTI") return [];
  const v = validarContingut(fase, contingut);
  if (!v.success) return [];
  return fase === "SEGUIMENT" ? (v.data as Seguiment).verificacions : (v.data as AnalisiMulti).verificacionsCompromisos;
}

export async function detallProposta(espaiId: string, id: string): Promise<PropostaDetall | null> {
  const p = await prisma.parlamentAnalisiProposta.findFirst({ where: { id, espaiId }, include: PROPOSTA_INCLUDE });
  if (!p) return null;
  let compromisosAfectats: CompromisAfectat[] | undefined;
  const vs = verificacionsDe(p.fase, p.contingut);
  if (vs.length) {
    const ks = await prisma.parlamentCompromis.findMany({ where: { espaiId, id: { in: Array.from(new Set(vs.map((v) => v.compromisId))) } }, select: { id: true, numero: true, text: true, estat: true, seguiment: true } });
    const perId = new Map(ks.map((k) => [k.id, k]));
    compromisosAfectats = [];
    for (const v of vs) {
      const k = perId.get(v.compromisId);
      if (!k) continue;
      const d = decidirVerificacio(k, v, p.createdAt);
      compromisosAfectats.push({ id: k.id, numero: k.numero, text: k.text, estatActual: k.estat as EstatCompromis, estatNou: v.estat, conflicteManual: d.conflicteManual, accio: d.accio });
    }
  }
  return {
    ...serialitzarProposta(p),
    contingut: p.contingut as unknown as PropostaDetall["contingut"],
    calculat: (p.calculat as unknown as PropostaDetall["calculat"]) ?? null,
    compromisosAfectats,
  };
}

export const COMPROMIS_INCLUDE = { sessio: SESSIO_SELECT } as const;

export function serialitzarCompromis(c: ParlamentCompromis & { sessio: { id: string; organCodi: string; organNom: string; numSessio: string | null; data: Date } }): Compromis {
  return {
    id: c.id,
    numero: c.numero,
    sessioId: c.sessioId,
    sessio: sessioDTO(c.sessio),
    text: c.text,
    autorNom: c.autorNom,
    diputatCodi: c.diputatCodi,
    carrec: c.carrec,
    departament: c.departament,
    grupCodi: c.grupCodi,
    tema: c.tema,
    tipus: c.tipus as Compromis["tipus"],
    termini: c.termini,
    dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null,
    inici: c.inici,
    fontId: c.fontId,
    cita: c.cita,
    estat: c.estat as EstatCompromis,
    seguiment: Array.isArray(c.seguiment) ? (c.seguiment as unknown as EntradaSeguiment[]) : [],
    createdAt: c.createdAt.toISOString(),
  };
}

// ─── Acceptar / rebutjar / editar ─────────────────────────────────────────────

async function aplicarVerificacions(
  tx: Prisma.TransactionClient,
  espaiId: string,
  verificacions: Verificacio[],
  ctx: { propostaId: string; fase: FaseAnalisi; propostaCreatedAt: Date }
): Promise<{ aplicades: number; nomesHistorial: number; omeses: number }> {
  const r = { aplicades: 0, nomesHistorial: 0, omeses: 0 };
  for (const v of verificacions) {
    const k = await tx.parlamentCompromis.findFirst({ where: { id: v.compromisId, espaiId } });
    if (!k) continue;
    const d = decidirVerificacio(k, v, ctx.propostaCreatedAt);
    if (d.accio === "OMET") {
      r.omeses++;
      continue;
    }
    const seguiment = Array.isArray(k.seguiment) ? (k.seguiment as unknown[]) : [];
    const entrada: EntradaSeguiment = {
      data: new Date().toISOString(), estat: v.estat, nota: v.nota, sessioId: v.sessioId ?? null, t: v.t ?? null, font: v.font ?? null, cita: v.cita ?? null,
      origen: "IA", autor: null, propostaId: ctx.propostaId, fase: ctx.fase,
    };
    seguiment.push(entrada);
    await tx.parlamentCompromis.update({ where: { id: k.id }, data: { ...(d.accio === "APLICA" ? { estat: v.estat } : {}), seguiment: seguiment as Prisma.InputJsonValue } });
    if (d.accio === "APLICA") r.aplicades++;
    else r.nomesHistorial++;
  }
  return r;
}

/** Accepta una proposta: SESSIO → vigent de la sessió + compromisos; MULTI → vigent; SEGUIMENT → verificacions. */
export async function acceptarProposta(espaiId: string, id: string, revisorId: string): Promise<{ fase: FaseAnalisi; sessioId: string | null; compromisosNous: number }> {
  return prisma.$transaction(
    async (tx) => {
      const p = await tx.parlamentAnalisiProposta.findFirst({ where: { id, espaiId } });
      if (!p) throw new AnalisiError("Proposta no trobada", 404);
      if (p.estat !== "PENDENT") throw new AnalisiError("Aquesta proposta ja s'ha revisat", 409);
      const fase = p.fase as FaseAnalisi;
      const v = validarContingut(fase, p.contingut);
      if (!v.success) throw new AnalisiError(`El contingut ja no és vàlid:\n${errorsValidacio(v.error)}`);
      let compromisosNous = 0;
      if (fase === "SESSIO" && p.sessioId) {
        const c = v.data as AnalisiSessio;
        await tx.parlamentAnalisiProposta.updateMany({ where: { espaiId, sessioId: p.sessioId, fase: "SESSIO", estat: "ACCEPTADA" }, data: { estat: "SUBSTITUIDA" } });
        const existents = await tx.parlamentCompromis.findMany({ where: { espaiId, sessioId: p.sessioId }, select: { text: true } });
        const vistos = new Set(existents.map((e) => textNorm(e.text)));
        const max = await tx.parlamentCompromis.aggregate({ where: { espaiId }, _max: { numero: true } });
        let numero = max._max.numero ?? 0;
        for (const k of c.compromisos) {
          const tn = textNorm(k.text);
          if (vistos.has(tn)) continue;
          vistos.add(tn);
          compromisosNous++;
          await tx.parlamentCompromis.create({
            data: {
              espaiId, sessioId: p.sessioId, propostaId: p.id, numero: ++numero, text: k.text,
              autorNom: k.nom ?? null, diputatCodi: k.personaId && !k.personaId.startsWith("nom:") ? k.personaId : null,
              carrec: k.carrec ?? null, departament: k.departament ?? null, grupCodi: k.grupCodi ?? null, tema: k.tema ?? null, tipus: k.tipus,
              termini: k.termini ?? null, dataPrevista: k.dataPrevista ? new Date(`${k.dataPrevista}T12:00:00Z`) : null,
              inici: k.t ?? null, fontId: k.font ?? null, cita: k.cita ?? null,
            },
          });
        }
      } else if (fase === "MULTI") {
        await tx.parlamentAnalisiProposta.updateMany({ where: { espaiId, fase: "MULTI", estat: "ACCEPTADA" }, data: { estat: "SUBSTITUIDA" } });
        const c = v.data as AnalisiMulti;
        if (c.verificacionsCompromisos.length) await aplicarVerificacions(tx, espaiId, c.verificacionsCompromisos, { propostaId: p.id, fase, propostaCreatedAt: p.createdAt });
      } else if (fase === "SEGUIMENT") {
        await aplicarVerificacions(tx, espaiId, (v.data as Seguiment).verificacions, { propostaId: p.id, fase, propostaCreatedAt: p.createdAt });
      }
      await tx.parlamentAnalisiProposta.update({ where: { id: p.id }, data: { estat: "ACCEPTADA", revisatPerId: revisorId, revisatAt: new Date() } });
      return { fase, sessioId: p.sessioId, compromisosNous };
    },
    { timeout: 30_000 }
  );
}

export async function rebutjarProposta(espaiId: string, id: string, revisorId: string, motiu: string): Promise<void> {
  const r = await prisma.parlamentAnalisiProposta.updateMany({
    where: { id, espaiId, estat: "PENDENT" },
    data: { estat: "REBUTJADA", revisatPerId: revisorId, revisatAt: new Date(), motiuRebuig: motiu.slice(0, 2000) || null },
  });
  if (!r.count) throw new AnalisiError("Proposta no trobada o ja revisada", 409);
}

/** Edita el contingut d'una proposta PENDENT (es torna a normalitzar i validar). */
export async function editarProposta(espaiId: string, id: string, contingut: unknown): Promise<{ avisos: string[] }> {
  const p = await prisma.parlamentAnalisiProposta.findFirst({ where: { id, espaiId }, select: { fase: true, estat: true, avisos: true } });
  if (!p) throw new AnalisiError("Proposta no trobada", 404);
  if (p.estat !== "PENDENT") throw new AnalisiError("Només es poden editar les propostes pendents", 409);
  const n = normalitzaContingut(p.fase as FaseAnalisi, contingut);
  if (!n.ok) throw new AnalisiError(`El contingut no compleix l'esquema:\n${n.errors}`);
  const refs = await refsEspai(espaiId);
  const avisos = [...n.avisos, ...refsDesconegudes(n.data, { grups: refs.grups, sessions: refs.sessions, compromisos: refs.compromisos })];
  await prisma.parlamentAnalisiProposta.update({
    where: { id },
    data: { contingut: n.data as Prisma.InputJsonValue, avisos: avisos.length ? (avisos.slice(0, 100) as Prisma.InputJsonValue) : Prisma.DbNull },
  });
  return { avisos };
}

// ─── Lectura ──────────────────────────────────────────────────────────────────

/** Anàlisi vigent (acceptada) d'una sessió. */
export async function analisiVigent(espaiId: string, sessioId: string) {
  const p = await prisma.parlamentAnalisiProposta.findFirst({
    where: { espaiId, sessioId, fase: "SESSIO", estat: "ACCEPTADA" },
    orderBy: { revisatAt: "desc" },
  });
  if (!p) return null;
  const v = validarContingut("SESSIO", p.contingut);
  const analisi = (v.success ? v.data : p.contingut) as AnalisiSessio;
  return { propostaId: p.id, analisi, acceptadaAt: p.revisatAt?.toISOString() ?? null, model: p.model, font: p.font, calculat: (p.calculat as unknown as MetriquesSessio | null) ?? null };
}

/** Transversal vigent i indicadors calculats per Clio ara. */
export async function multiVigent(espaiId: string): Promise<{
  vigent: { propostaId: string; analisi: AnalisiMulti; acceptadaAt: string | null; model: string | null } | null;
  calcul: CalculMulti;
  sessionsAnalitzades: number;
  sessionsNoIncloses: Array<{ id: string; organNom: string; numSessio: string | null; data: string }>;
}> {
  const [m, acceptades, compromisos, grups] = await Promise.all([
    prisma.parlamentAnalisiProposta.findFirst({ where: { espaiId, fase: "MULTI", estat: "ACCEPTADA" }, orderBy: { revisatAt: "desc" } }),
    prisma.parlamentAnalisiProposta.findMany({
      where: { espaiId, fase: "SESSIO", estat: "ACCEPTADA" },
      select: { sessioId: true, contingut: true, calculat: true, sessio: SESSIO_SELECT },
      orderBy: { createdAt: "asc" },
    }),
    prisma.parlamentCompromis.findMany({ where: { espaiId }, select: { estat: true, dataPrevista: true } }),
    prisma.parlamentGrup.findMany({ where: { espaiId }, select: { codi: true, nom: true, sigles: true } }),
  ]);
  const entrades = acceptades
    .map((a) => {
      const v = validarContingut("SESSIO", a.contingut);
      return v.success && a.sessioId ? { sessioId: a.sessioId, analisi: v.data as AnalisiSessio, metriques: (a.calculat as unknown as MetriquesSessio | null) ?? null } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const vm = m ? validarContingut("MULTI", m.contingut) : null;
  const vigent = m && vm?.success ? { propostaId: m.id, analisi: vm.data as AnalisiMulti, acceptadaAt: m.revisatAt?.toISOString() ?? null, model: m.model } : null;
  const inclosos = new Set(vigent?.analisi.sessioIds ?? []);
  return {
    vigent,
    calcul: calculaMulti(entrades, compromisos, grups),
    sessionsAnalitzades: entrades.length,
    sessionsNoIncloses: acceptades
      .filter((a) => a.sessio && !inclosos.has(a.sessio.id))
      .map((a) => ({ id: a.sessio!.id, organNom: a.sessio!.organNom, numSessio: a.sessio!.numSessio, data: a.sessio!.data.toISOString() })),
  };
}
