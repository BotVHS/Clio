/**
 * Dia D — utilitats compartides de les rutes de camp (NOMÉS servidor).
 */

import { prisma } from "./prisma";
import { potMesa, type ActorDiaD } from "./diad-acces";
import { dinsAmbit, type Ubicacio } from "./diad-core";
import { resolAmbitMunicipi } from "./diad-territori";
import { desaFoto, ErrorFitxer, MIDA_MAXIMA_FOTO } from "./diad-fitxers";
import { DIAD_FOTOS } from "./diad-contracte";

export type UbicacioResolta = (Ubicacio & { municipiIne: string; prioritaria?: boolean }) | null;

/**
 * Ubicació d'un element creat des del camp. Sense referència explícita, es pren la mesa (o el
 * col·legi) de la primera assignació de l'actor. Comprova que l'actor hi té accés.
 */
export async function ubicacioCamp(actor: ActorDiaD, ref: { mesaId?: string; colegiId?: string; municipiIne?: string }): Promise<UbicacioResolta> {
  let mesaId = ref.mesaId;
  let colegiId = ref.colegiId;
  let municipiIne = ref.municipiIne;
  if (!mesaId && !colegiId && !municipiIne) {
    const primera = actor.assignacions.find((a) => a.mesaId) ?? actor.assignacions[0];
    mesaId = primera?.mesaId ?? undefined;
    colegiId = primera?.colegiId ?? undefined;
    municipiIne = primera?.municipiIne ?? undefined;
  }
  if (mesaId) {
    const m = await prisma.diaDMesa.findFirst({ where: { id: mesaId, eleccioId: actor.eleccioId } });
    if (!m || !potMesa(actor, m)) return null;
    return { mesaId: m.id, colegiId: m.colegiId, municipiIne: m.municipiIne, comarcaCodi: m.comarcaCodi, vegueriaCodi: m.vegueriaCodi, prioritaria: m.prioritaria };
  }
  if (colegiId) {
    const c = await prisma.diaDColegi.findFirst({ where: { id: colegiId, eleccioId: actor.eleccioId } });
    if (!c) return null;
    const u = { colegiId: c.id, municipiIne: c.municipiIne, comarcaCodi: c.comarcaCodi, vegueriaCodi: c.vegueriaCodi };
    const ok = actor.warroomEdit || actor.assignacions.some((a) => a.colegiId === c.id || (!a.mesaId && !a.colegiId && a.municipiIne === c.municipiIne)) || actor.ambits.some((a) => dinsAmbit(a, u));
    return ok ? u : null;
  }
  if (municipiIne) {
    const t = resolAmbitMunicipi(municipiIne);
    const u = { municipiIne, comarcaCodi: t.comarcaCodi, vegueriaCodi: t.vegueriaCodi };
    const ok = actor.warroomEdit || actor.assignacions.some((a) => a.municipiIne === municipiIne) || actor.ambits.some((a) => dinsAmbit(a, u));
    return ok ? u : null;
  }
  return null;
}

export interface FotoRebuda {
  buffer: Buffer;
  mimeType: string;
}

/** Llegeix les fotos d'un multipart (camp `fotos` o `foto`, fins a DIAD_FOTOS.maxPerPeticio). */
export async function llegeixFotos(form: FormData): Promise<FotoRebuda[]> {
  const fitxers = [...form.getAll("fotos"), ...form.getAll("foto")].filter((f): f is File => typeof f !== "string");
  if (fitxers.length > DIAD_FOTOS.maxPerPeticio) throw new ErrorFitxer(`Màxim ${DIAD_FOTOS.maxPerPeticio} fotos per enviament`, 400);
  const out: FotoRebuda[] = [];
  for (const f of fitxers) {
    if (f.size > MIDA_MAXIMA_FOTO) throw new ErrorFitxer("Una foto és massa gran (màx. 15 MB)", 413);
    if (f.type && !f.type.startsWith("image/")) throw new ErrorFitxer("Només s'admeten imatges", 415);
    out.push({ buffer: Buffer.from(await f.arrayBuffer()), mimeType: f.type || "image/jpeg" });
  }
  return out;
}

/** Desa fotos i crea els DiaDFitxer associats. */
export async function desaFotos(
  eleccioId: string,
  carpeta: "actes" | "incidencies",
  fotos: FotoRebuda[],
  vincle: { actaId?: string; incidenciaId?: string },
  autor: { personaId?: string | null; userId?: string | null },
  extra: { capturatAt?: Date | null; tipusDocument?: string | null; sha256Client?: (string | undefined)[] }
) {
  const out: { id: string; sha256: string; sha256Original: string; coincideixHashClient: boolean | null }[] = [];
  for (let i = 0; i < fotos.length; i++) {
    const d = await desaFoto(eleccioId, carpeta, fotos[i].buffer);
    const f = await prisma.diaDFitxer.create({
      data: {
        eleccioId,
        path: d.path,
        mimeType: d.mimeType,
        mida: d.mida,
        sha256: d.sha256,
        sha256Original: d.sha256Original,
        encryptedFileKey: d.encryptedFileKey,
        encryptionIV: d.encryptionIV,
        encryptionAuthTag: d.encryptionAuthTag,
        actaId: vincle.actaId ?? null,
        incidenciaId: vincle.incidenciaId ?? null,
        pujatPerPersonaId: autor.personaId ?? null,
        pujatPerUserId: autor.userId ?? null,
        capturatAt: extra.capturatAt ?? null,
        tipusDocument: extra.tipusDocument ?? null,
      },
    });
    const client = extra.sha256Client?.[i];
    out.push({ id: f.id, sha256: d.sha256, sha256Original: d.sha256Original, coincideixHashClient: client ? client === d.sha256Original : null });
  }
  return out;
}
