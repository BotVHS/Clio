/**
 * Altaveu v2 — utilitats de servidor de les rutes d'exportació (paquet B):
 * accés a una exportació a través del seu projecte, serialització amb
 * `exportResum` (lib/altaveu/db.ts, de A) i creació d'exportacions.
 * NOMÉS servidor.
 */

import { NextResponse } from "next/server";
import type { Session } from "next-auth";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../prisma";
import { errorResponse } from "../../api-utils";
import type { FormatClip } from "../base";
import type { PresetExportId } from "../cataleg";
import { edicioDe, exportResum, hashRenderV2, revisionsRecursos, EXPORT_INCLUDE, type ExportRow } from "../db";
import { SEQUENCIA_PRINCIPAL, normalitzaEdicio, recursosDe, trobaSequencia, validaEdicio, vistaSequencia, type Edicio, type RecursValidacio } from "../edicio";
import { nivellProjecte, potEliminarProjecte, requireAltaveuApi, type ContextAltaveu, type NivellAltaveu, type ProjecteAcces } from "../acces";
import { ID_RE, type AmbitResum, type ExportResum } from "../api";
import { encuarRender, posicionsCua } from "../cua";

export const PROJECTE_EXPORT_SELECT = {
  id: true,
  titol: true,
  edicio: true,
  formatPrincipal: true,
  propietariId: true,
  espaiMunicipalId: true,
  visibilitat: true,
  membres: { select: { userId: true, rol: true } },
  espaiMunicipal: { select: { id: true, slug: true, nom: true } },
  ple: { select: { dataPle: true } },
  recursos: { select: { recurs: { select: { id: true, estat: true, fitxerRevisio: true, posterPath: true } } } },
} satisfies Prisma.VideoProjecteSelect;

export type ProjecteExport = Prisma.VideoProjecteGetPayload<{ select: typeof PROJECTE_EXPORT_SELECT }>;

/** Exportació amb el projecte i el resum de la cua global. */
export type ExportCua = ExportResum & { projecte: { id: string; titol: string; ambit: AmbitResum | null; posterUrl: string | null } | null };

/** Context (edició i revisions actuals) per saber si una exportació està desactualitzada. */
export function contextProjecte(p: ProjecteExport): { edicio: Edicio; rev: Record<string, number> } {
  const edicio = edicioDe(p.edicio, (p.formatPrincipal as FormatClip) ?? "9:16");
  return { edicio, rev: revisionsRecursos(edicio, p.recursos.map((x) => x.recurs)) };
}

export function resumExport(e: ExportRow, p: ProjecteExport, posicions: Map<string, number>, ctxP = contextProjecte(p)): ExportCua {
  const r = exportResum(e, { titol: p.titol, data: p.ple?.dataPle?.toISOString() ?? null, edicio: ctxP.edicio, recursosRevisio: ctxP.rev }, posicions);
  const poster = p.recursos.find((x) => x.recurs.posterPath)?.recurs;
  return {
    ...r,
    projecte: {
      id: p.id,
      titol: p.titol,
      ambit: p.espaiMunicipal ? { espaiId: p.espaiMunicipal.id, slug: p.espaiMunicipal.slug, nom: p.espaiMunicipal.nom } : null,
      posterUrl: r.posterUrl ?? (poster ? `/api/altaveu/recursos/${encodeURIComponent(poster.id)}/media/poster?projecte=${encodeURIComponent(p.id)}` : null),
    },
  };
}

type Falla = { ok: false; response: Response };

/**
 * Guard d'una exportació: accés pel seu projecte (404 si no el pot veure; 403
 * si no arriba a `min`). Amb `min = "ELIMINAR"`: l'autor (amb edició) o qui pot
 * eliminar el projecte.
 */
export async function requireExport(
  id: string,
  min: NivellAltaveu | "ELIMINAR",
): Promise<{ ok: true; ctx: ContextAltaveu; session: Session; exp: ExportRow; projecte: ProjecteExport; nivell: NivellAltaveu } | Falla> {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r;
  const noTrobat: Falla = { ok: false, response: errorResponse("Exportació no trobada", "NOT_FOUND", 404) };
  if (!ID_RE.test(id)) return noTrobat;
  const exp = await prisma.videoExport.findUnique({ where: { id }, include: EXPORT_INCLUDE });
  if (!exp) return noTrobat;
  const projecte = await prisma.videoProjecte.findUnique({ where: { id: exp.projecteId }, select: PROJECTE_EXPORT_SELECT });
  if (!projecte) return noTrobat;
  const nivell = nivellProjecte(r.ctx, projecte as ProjecteAcces);
  if (nivell === "NONE") return noTrobat;
  if (min === "ELIMINAR") {
    const autor = exp.autorId === r.ctx.userId && nivell === "EDIT";
    if (!autor && !potEliminarProjecte(r.ctx, projecte as ProjecteAcces)) return { ok: false, response: errorResponse("Només l'autor o qui pot eliminar el projecte pot eliminar aquesta exportació", "FORBIDDEN", 403) };
  } else if (min === "EDIT" && nivell !== "EDIT") {
    return { ok: false, response: errorResponse("No pots modificar aquesta exportació", "FORBIDDEN", 403) };
  }
  return { ok: true, ctx: r.ctx, session: r.session, exp, projecte, nivell };
}

/**
 * Crea exportacions (FINAL o PREVISUALITZACIO) amb l'edició ACTUAL del
 * projecte i les encua. Si n'hi ha una d'idèntica en curs (mateix hash,
 * format, preset i tipus), la reaprofita.
 */
export async function crearExportacions(p: ProjecteExport, autorId: string, sortides: Array<{ format: FormatClip; preset: PresetExportId }>, tipus: "FINAL" | "PREVISUALITZACIO", sequenciaId: string | null = null): Promise<string[]> {
  const ctxP = contextProjecte(p);
  const rev = ctxP.rev;
  // v3 (C10, P3): exportar una altra seqüència = congelar-ne la vista (la feina la renderitza igual que la principal)
  const edicio = sequenciaId && sequenciaId !== SEQUENCIA_PRINCIPAL && trobaSequencia(ctxP.edicio, sequenciaId) ? normalitzaEdicio(vistaSequencia(ctxP.edicio, sequenciaId)) : ctxP.edicio;
  const seq = edicio === ctxP.edicio ? null : sequenciaId;
  const ids: string[] = [];
  for (const s of sortides) {
    const hash = hashRenderV2(edicio, s.format, rev);
    const ja = await prisma.videoExport.findFirst({ where: { projecteId: p.id, format: s.format, preset: s.preset, tipus, edicioHash: hash, estat: { in: ["PENDENT", "RENDERITZANT"] } }, select: { id: true } });
    if (ja) {
      ids.push(ja.id);
      continue;
    }
    const e = await prisma.videoExport.create({
      data: {
        projecteId: p.id,
        autorId,
        format: s.format,
        preset: s.preset,
        tipus,
        fase: "A la cua",
        edicioHash: hash,
        edicio: edicio as unknown as Prisma.InputJsonValue,
        recursosRevisio: rev,
        ...(seq ? { sequenciaId: seq } : {}),
      },
      select: { id: true },
    });
    ids.push(e.id);
    await encuarRender(e.id, 0);
  }
  return ids;
}

/** Serialitza exportacions d'un projecte. */
export async function resumsDe(ids: string[], p: ProjecteExport): Promise<ExportCua[]> {
  const [rows, posicions] = await Promise.all([prisma.videoExport.findMany({ where: { id: { in: ids } }, include: EXPORT_INCLUDE, orderBy: { createdAt: "desc" } }), posicionsCua()]);
  const c = contextProjecte(p);
  return rows.map((e) => resumExport(e, p, posicions, c));
}

/**
 * Comprova que els recursos de l'edició permeten exportar: validació contra
 * els intervals descarregats (422 «cal ampliar»), àmbit i estat. Retorna
 * `esperant` si algun recurs encara s'està preparant (l'exportació queda a
 * exportarEnLlest).
 */
export async function comprovaRecursos(p: ProjecteExport, edicio: Edicio): Promise<{ resposta: Response } | { esperant: boolean }> {
  const ids = recursosDe(edicio);
  const recursos = await prisma.videoRecurs.findMany({
    where: { id: { in: ids } },
    select: { id: true, tipus: true, estat: true, origenInici: true, origenFi: true, fitxerOffset: true, durada: true, espaiMunicipalId: true },
  });
  const v = validaEdicio(edicio, recursos.map((r) => ({ ...r, tipus: r.tipus as RecursValidacio["tipus"] })), p.espaiMunicipalId);
  if (!v.ok) {
    const e = v.error;
    if ("cal" in e) return { resposta: NextResponse.json({ ...e, error: "L'edició surt del tros descarregat d'un mitjà: cal ampliar-lo", code: "CAL_AMPLIAR" }, { status: 422 }) };
    if (e.codi === "AMBIT_INCOMPATIBLE") return { resposta: NextResponse.json({ ...e, error: "El projecte barreja mitjans de diversos municipis", code: e.codi }, { status: 422 }) };
    return { resposta: errorResponse(e.codi === "RECURS_INEXISTENT" ? "Algun mitjà del projecte ja no existeix" : "Algun clip fa servir un mitjà d'un tipus incompatible", e.codi, 422) };
  }
  if (!ids.length && !edicio.pistes.some((x) => x.clips.length)) return { resposta: errorResponse("El projecte és buit", "VALIDATION_ERROR", 422) };
  const malament = recursos.find((r) => ["ERROR", "CANCELLAT", "ARXIVAT"].includes(r.estat));
  if (malament) return { resposta: errorResponse(malament.estat === "ARXIVAT" ? "Algun mitjà s'ha arxivat: restaura'l abans d'exportar" : "Algun mitjà no s'ha pogut preparar: torna-ho a provar abans d'exportar", "CONFLICT", 409) };
  return { esperant: recursos.some((r) => r.estat !== "LLEST") };
}

/** Límit d'exportacions per usuari i dia (protecció de la CPU del servidor). */
export function quotaDiaria(): number {
  const n = parseInt(process.env.ALTAVEU_MAX_EXPORTS_DIA ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 200;
}
