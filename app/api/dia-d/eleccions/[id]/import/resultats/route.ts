/**
 * POST /api/dia-d/eleccions/[id]/import/resultats — resultats per mesa (font=PROVISIONAL|OFICIAL).
 * Després de confirmar, es recalcula la comparació C-06 de les actes afectades.
 * Permisos diad.import EDIT.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { errorResponse } from "@/lib/api-utils";
import { carregaEleccio, json, metaReq, noTrobat } from "@/lib/diad";
import { aplicaResultats, llegeixImport } from "@/lib/diad-import";
import { parseFilesResultats } from "@/lib/diad-import-core";
import { importResultatsFontSchema } from "@/lib/diad-schemas";
import type { ImportResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Params = { params: { id: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.import", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const lectura = await llegeixImport(req);
  if (!lectura.ok) return lectura.response;
  const font = importResultatsFontSchema.safeParse(lectura.camps.font ?? req.nextUrl.searchParams.get("font") ?? "PROVISIONAL");
  if (!font.success) return errorResponse("font ha de ser PROVISIONAL o OFICIAL", "VALIDATION_ERROR", 400);
  const candidatures = await prisma.diaDCandidatura.findMany({ where: { eleccioId: e.id } });
  const p = parseFilesResultats(lectura.files, candidatures);
  const resposta: ImportResposta = {
    mode: lectura.mode,
    files: lectura.files.length,
    valides: p.valides.length,
    errors: p.errors.slice(0, 500),
    avisos: p.avisos.slice(0, 500),
    columnes: { ...p.columnes, ...Object.fromEntries(Object.entries(p.candidatures).map(([h, id]) => [`candidatura:${candidatures.find((c) => c.id === id)?.sigles ?? id}`, h])) },
    mostra: p.valides.slice(0, 50).map((f) => ({ fila: f.fila, mesa: f.mesa.codi, electors: f.electors, votants: f.votants, nuls: f.nuls, blanc: f.blanc, linies: f.linies.length })),
  };
  if (lectura.mode === "previsualitza") return json<ImportResposta>(resposta);
  if (!p.valides.length) return errorResponse("No hi ha cap fila vàlida per importar", "VALIDATION_ERROR", 400);
  const r = await aplicaResultats(e, p.valides, font.data, user.id);
  resposta.resultat = r.resultat;
  resposta.avisos = [...resposta.avisos, ...r.avisos].slice(0, 500);
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_IMPORT_RESULTATS",
    resource: "DiaDEleccio",
    resourceId: e.id,
    details: { font: font.data, files: lectura.files.length, desats: r.resultat.creats, omesos: r.resultat.omesos },
    ...metaReq(req),
  });
  return json<ImportResposta>(resposta);
}
