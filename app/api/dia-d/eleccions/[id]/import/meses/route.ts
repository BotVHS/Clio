/**
 * POST /api/dia-d/eleccions/[id]/import/meses — importa col·legis i meses (XLSX/CSV o JSON).
 * mode=previsualitza (no desa) | confirma. Permís diad.import EDIT.
 */
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { carregaEleccio, json, metaReq, noTrobat } from "@/lib/diad";
import { llegeixImport, aplicaMeses } from "@/lib/diad-import";
import { parseFilesMeses } from "@/lib/diad-import-core";
import { errorResponse } from "@/lib/api-utils";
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
  const p = parseFilesMeses(lectura.files);
  const resposta: ImportResposta = {
    mode: lectura.mode,
    files: lectura.files.length,
    valides: p.valides.length,
    errors: p.errors.slice(0, 500),
    avisos: p.avisos.slice(0, 500),
    columnes: p.columnes,
    mostra: p.valides.slice(0, 50).map((f) => ({ ...f })),
  };
  if (lectura.mode === "previsualitza") return json<ImportResposta>(resposta);
  if (!p.valides.length) return errorResponse("No hi ha cap fila vàlida per importar", "VALIDATION_ERROR", 400);
  resposta.resultat = await aplicaMeses(e, p.valides);
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_IMPORT_MESES",
    resource: "DiaDEleccio",
    resourceId: e.id,
    details: { files: lectura.files.length, valides: p.valides.length, errors: p.errors.length, ...resposta.resultat.detall, creats: resposta.resultat.creats, actualitzats: resposta.resultat.actualitzats },
    ...metaReq(req),
  });
  return json<ImportResposta>(resposta);
}
