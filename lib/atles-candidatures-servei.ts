/**
 * Atles — servei de candidatures (servidor): detall amb validació LOREG, flux editable
 * (transicions) i historial.
 */

import { prisma } from "./prisma";
import { calcul, type CtxApi } from "./atles-api";
import { personaRef, potVeure } from "./atles-privacitat";
import { includeCandidatura, validacioDe, vistaCandidaturaResum, vistaValidacio } from "./atles-vistes";
import type { AtlesCandidaturaDetall } from "./atles-contracte";

export async function candidaturaDetall(id: string, api: CtxApi): Promise<AtlesCandidaturaDetall | null> {
  const c = await prisma.atlesCandidatura.findUnique({ where: { id }, include: includeCandidatura });
  if (!c) return null;
  const [{ ctx, alertes }, estats, historial] = await Promise.all([
    calcul(c.eleccioId),
    prisma.atlesEstatCandidatura.findMany({ where: { actiu: true }, orderBy: { ordre: "asc" } }),
    prisma.atlesCandidaturaHistorial.findMany({ where: { candidaturaId: id }, orderBy: { data: "desc" }, take: 100 }),
  ]);
  const autors = Array.from(new Set(historial.map((h) => h.autorId).filter((x): x is string => !!x)));
  const noms = new Map((autors.length ? await prisma.user.findMany({ where: { id: { in: autors } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
  const v = validacioDe(c, ctx);
  const veuCandidats = potVeure(api.perm.candidatures);
  const transicions = estats.filter((e) => e.clau !== c.estat.clau && (c.estat.transicions.length === 0 || c.estat.transicions.includes(e.clau)));
  const entrada = historial.find((h) => h.estatNou === c.estat.clau);
  const terminiEstat = c.estat.terminiDies && entrada ? new Date(entrada.data.getTime() + c.estat.terminiDies * 86400000).toISOString().slice(0, 10) : null;
  return {
    ...vistaCandidaturaResum(c, ctx, api.perm, alertes),
    notes: c.notes,
    candidats: veuCandidats
      ? c.candidats.map((x) => ({
          id: x.id,
          persona: personaRef(x.persona, "CANDIDATURA", api.perm)!,
          ordre: x.ordre,
          suplent: x.suplent,
          estat: x.estat,
          acceptacioSignada: x.acceptacioSignada,
          elegibilitatVerificada: x.elegibilitatVerificada,
          excepcioMilitancia: x.excepcioMilitancia,
          notes: x.notes,
        }))
      : [],
    candidatsOcults: veuCandidats ? 0 : c.candidats.length,
    validacio: vistaValidacio(v),
    transicions: transicions.map((e) => ({ clau: e.clau, nom: e.nom, ordre: e.ordre, color: e.color, fase: e.fase })),
    historial: historial.map((h) => ({ estatAbans: h.estatAbans, estatNou: h.estatNou, motiu: h.motiu, autor: h.autorId ? noms.get(h.autorId) ?? null : null, data: h.data.toISOString() })),
    terminiEstat,
  };
}
