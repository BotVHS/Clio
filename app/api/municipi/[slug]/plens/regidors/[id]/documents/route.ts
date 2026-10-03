import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { logger } from "@/lib/logger";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { DOCUMENT_MAX_BYTES } from "@/lib/municipi-plens";
import { DocumentError } from "@/lib/municipi-plens-documents";
import {
  documentEnllacSchema, esTipusDocumentRegidor, MAX_DOCUMENTS_REGIDOR, nomDeUrl,
  type DocumentRegidor, type DocumentsResponse, type TipusDocumentRegidor,
} from "@/lib/municipi-regidor-perfil";
import {
  DOCUMENT_REGIDOR_SELECT, desarFitxerRegidor, esAdminFitxa, nomsUsuaris, serialitzarDocumentRegidor,
} from "@/lib/municipi-regidor-fitxa-server";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: { slug: string; id: string } };

/** Fitxers per petició */
const MAX_FITXERS = 10;

/** Documents adjunts a la fitxa (plens VIEW; adjuntar i esborrar és dels administradors). */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  if (!(await prisma.municipiRegidor.count({ where: { id: params.id, espaiId } }))) return errorResponse("No trobat", "NOT_FOUND", 404);
  const docs = await prisma.municipiRegidorDocument.findMany({
    where: { regidorId: params.id, espaiId },
    orderBy: [{ createdAt: "desc" }],
    select: DOCUMENT_REGIDOR_SELECT,
  });
  const autors = await nomsUsuaris(docs.map((d) => d.autorId));
  const body: DocumentsResponse = { documents: docs.map((d) => serialitzarDocumentRegidor(d, autors)), admin: esAdminFitxa(perm.access) };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}

function dataDe(v: unknown): Date | null {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00Z`) : null;
}

/**
 * Adjunta documents (només administradors):
 *  - multipart/form-data: `fitxers` (1-10; pdf, docx, txt, md), `tipus`, `data` (AAAA-MM-DD), `notes`
 *  - application/json: DocumentEnllacInput (enllaç i/o text enganxat d'una notícia)
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!esAdminFitxa(perm.access)) return errorResponse("Només els administradors poden adjuntar documents", "FORBIDDEN", 403);
  const espaiId = perm.access.espai.id;
  const regidor = await prisma.municipiRegidor.findFirst({
    where: { id: params.id, espaiId },
    select: { id: true, _count: { select: { documents: true } } },
  });
  if (!regidor) return errorResponse("No trobat", "NOT_FOUND", 404);

  const creats: DocumentRegidor[] = [];
  const autors = new Map([[perm.session.user.id, perm.session.user.name ?? ""]]);
  const tipusCt = req.headers.get("content-type") ?? "";
  try {
    if (tipusCt.includes("application/json")) {
      if (regidor._count.documents >= MAX_DOCUMENTS_REGIDOR) return errorResponse(`Màxim ${MAX_DOCUMENTS_REGIDOR} documents per regidor`, "VALIDATION_ERROR", 400);
      const parsed = documentEnllacSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
      const d = parsed.data;
      const text = d.text?.trim() || null;
      const nom = d.nom?.trim() || (d.url ? nomDeUrl(d.url) : (text ?? "").split("\n")[0].slice(0, 120) || "Text enganxat");
      const row = await prisma.municipiRegidorDocument.create({
        data: {
          regidorId: regidor.id, espaiId, tipus: d.tipus, nom, url: d.url?.trim() || null, text, caracters: text?.length ?? 0,
          data: dataDe(d.data), notes: d.notes?.trim() || null, autorId: perm.session.user.id,
        },
        select: DOCUMENT_REGIDOR_SELECT,
      });
      creats.push(serialitzarDocumentRegidor(row, autors));
    } else {
      const len = Number(req.headers.get("content-length") ?? 0);
      if (len > MAX_FITXERS * DOCUMENT_MAX_BYTES + 1024 * 1024) return errorResponse("La petició és massa gran", "VALIDATION_ERROR", 413);
      const form = await req.formData().catch(() => null);
      const fitxers = (form?.getAll("fitxers") ?? []).filter((f): f is File => f instanceof File);
      if (!form || !fitxers.length) return errorResponse("Falta algun fitxer", "VALIDATION_ERROR", 400);
      if (fitxers.length > MAX_FITXERS) return errorResponse(`Màxim ${MAX_FITXERS} fitxers alhora`, "VALIDATION_ERROR", 400);
      if (regidor._count.documents + fitxers.length > MAX_DOCUMENTS_REGIDOR) return errorResponse(`Màxim ${MAX_DOCUMENTS_REGIDOR} documents per regidor`, "VALIDATION_ERROR", 400);
      const tipus = form.get("tipus") ?? "ALTRE";
      if (!esTipusDocumentRegidor(tipus)) return errorResponse("Tipus de document no vàlid", "VALIDATION_ERROR", 400);
      const notesRaw = form.get("notes");
      const notes = typeof notesRaw === "string" && notesRaw.trim() ? notesRaw.trim().slice(0, 2000) : null;
      for (const f of fitxers) {
        const row = await desarFitxerRegidor({
          espaiId, regidorId: regidor.id, autorId: perm.session.user.id, tipus: tipus as TipusDocumentRegidor,
          nom: f.name, buffer: Buffer.from(await f.arrayBuffer()), data: dataDe(form.get("data")), notes,
        });
        creats.push(serialitzarDocumentRegidor(row, autors));
      }
    }
  } catch (e) {
    if (e instanceof DocumentError) {
      if (!creats.length) return errorResponse(e.message, "VALIDATION_ERROR", 400);
      // Alguns s'han desat: es retornen i s'avisa de l'error
      return NextResponse.json({ documents: creats, error: e.message }, { status: 207 });
    }
    logger.error({ err: e, regidorId: regidor.id }, "[regidors] error desant document");
    return errorResponse("No s'ha pogut desar el document", "INTERNAL_ERROR", 500);
  } finally {
    if (creats.length) {
      await audit({
        userId: perm.session.user.id, userEmail: perm.session.user.email,
        action: "MUNICIPI_REGIDOR_DOCUMENT_UPLOAD", resource: "MunicipiRegidorDocument", resourceId: regidor.id,
        details: { espaiId, documents: creats.map((d) => ({ id: d.id, nom: d.nom, tipus: d.tipus, caracters: d.caracters })) },
        outcome: "SUCCESS", severity: "INFO",
        ipAddress: getClientIp(req), userAgent: getUserAgent(req),
      }).catch(() => null);
    }
  }
  return NextResponse.json({ documents: creats }, { status: 201 });
}
