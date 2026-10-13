/**
 * POST /api/dia-d/eleccions/[id]/import/persones — importa interventors, apoderats i
 * coordinadors (amb assignació a mesa o col·legi si el fitxer la porta). DNI, telèfon i correu
 * es xifren al servidor; deduplicació pel hash del DNI. Permisos diad.import i diad.persones EDIT.
 * La previsualització mai mostra DNI ni telèfons en clar.
 */
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { hasPermission } from "@/lib/permissions";
import { audit } from "@/lib/audit-logger";
import { errorResponse } from "@/lib/api-utils";
import { carregaEleccio, json, metaReq, noTrobat } from "@/lib/diad";
import { aplicaPersones, llegeixImport } from "@/lib/diad-import";
import { parseFilesPersones } from "@/lib/diad-import-core";
import { mascaraDni, mascaraTelefon } from "@/lib/diad-core";
import type { ImportResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Params = { params: { id: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.import", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  if (!(await hasPermission(user.id, user.role, "diad.persones", "EDIT"))) return errorResponse("Cal permís per gestionar persones", "FORBIDDEN", 403);
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const lectura = await llegeixImport(req);
  if (!lectura.ok) return lectura.response;
  const p = parseFilesPersones(lectura.files);
  const resposta: ImportResposta = {
    mode: lectura.mode,
    files: lectura.files.length,
    valides: p.valides.length,
    errors: p.errors.slice(0, 500),
    avisos: p.avisos.slice(0, 500),
    columnes: p.columnes,
    mostra: p.valides.slice(0, 50).map((f) => ({
      fila: f.fila,
      nom: f.nom,
      dni: f.dni ? mascaraDni(f.dni.slice(-4)) : null,
      telefon: mascaraTelefon(f.telefon),
      email: f.email ? "•••" : null,
      rol: f.rol,
      municipiIne: f.municipiIne,
      colegi: f.colegi,
      mesa: f.mesa?.codi ?? null,
      torn: f.torn,
    })),
  };
  if (lectura.mode === "previsualitza") return json<ImportResposta>(resposta);
  if (!p.valides.length) return errorResponse("No hi ha cap fila vàlida per importar", "VALIDATION_ERROR", 400);
  const r = await aplicaPersones(e, p.valides, user.id);
  resposta.resultat = r.resultat;
  resposta.avisos = [...resposta.avisos, ...r.avisos].slice(0, 500);
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_IMPORT_PERSONES",
    resource: "DiaDEleccio",
    resourceId: e.id,
    details: { files: lectura.files.length, valides: p.valides.length, errors: p.errors.length, creats: r.resultat.creats, actualitzats: r.resultat.actualitzats, assignacions: r.resultat.detall.assignacions },
    severity: "WARN",
    ...metaReq(req),
  });
  return json<ImportResposta>(resposta);
}
