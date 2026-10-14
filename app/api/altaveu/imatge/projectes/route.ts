import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { potCrear, requireAltaveuApi, visibilitatsPermeses } from "@/lib/altaveu/acces";
import { auditAltaveuParams, espaiPerSlug, esVisibleMarcaPlantilla, marcaDe } from "@/lib/altaveu/db";
import { ID_RE, crearProjecteImatgeSchema, parseAmbit, type LlistaProjectesImatgeResponse, type OrigenProjecteImatge } from "@/lib/imatge/api";
import { comprovaReferencies, filtreProjectesImatgeVisibles } from "@/lib/imatge/acces";
import { PROJECTE_IMATGE_DETALL_INCLUDE, PROJECTE_IMATGE_RESUM_INCLUDE, desnormalitza, hashDocument, projecteImatgeDetall, projecteImatgeResum, sincronitzaRecursosImatge } from "@/lib/imatge/db";
import { marcaImatgeDe, type MarcaImatge } from "@/lib/imatge/marca";
import { BLANC, NEGRE } from "@/lib/imatge/model/base";
import { documentNou } from "@/lib/imatge/model/consultes";
import type { DocumentImatge } from "@/lib/imatge/model/document";
import { provaDocument } from "@/lib/imatge/model/validacio";
import { plantilla as plantillaReg } from "@/lib/imatge/registre";
import { validaDocumentRegistres } from "@/lib/imatge/registre/valida";

export const dynamic = "force-dynamic";

/**
 * GET /api/altaveu/imatge/projectes?ambit=meus|compartits|organitzacio|mun:<slug>&estat=ARXIVAT&q=&cursor=&limit=
 * Projectes d'imatge visibles (lib/imatge/acces.ts). Sense `estat`, tots els no arxivats.
 */
export async function GET(req: NextRequest) {
  const r = await requireAltaveuApi("VIEW");
  if (!r.ok) return r.response;
  const { ctx } = r;
  const sp = req.nextUrl.searchParams;
  const ambit = parseAmbit(sp.get("ambit"));
  const q = (sp.get("q") ?? "").trim().slice(0, 120);
  const cursor = sp.get("cursor");
  const limit = Math.min(100, Math.max(1, Number(sp.get("limit")) || 50));

  const and: Prisma.ImatgeProjecteWhereInput[] = [filtreProjectesImatgeVisibles(ctx), { estat: sp.get("estat") === "ARXIVAT" ? "ARXIVAT" : { not: "ARXIVAT" } }];
  if (ambit === "meus") and.push({ propietariId: ctx.userId });
  else if (ambit === "compartits") and.push({ membres: { some: { userId: ctx.userId } } });
  else if (ambit === "organitzacio") and.push({ espaiMunicipalId: null, visibilitat: "ORGANITZACIO" });
  else if (ambit?.startsWith("mun:")) {
    const espaiId = espaiPerSlug(ctx, ambit.slice(4));
    if (!espaiId) return NextResponse.json({ projectes: [], seguent: null } satisfies LlistaProjectesImatgeResponse);
    and.push({ espaiMunicipalId: espaiId });
  }
  if (q) and.push({ OR: [{ titol: { contains: q, mode: "insensitive" } }, { descripcio: { contains: q, mode: "insensitive" } }] });

  const rows = await prisma.imatgeProjecte.findMany({
    where: { AND: and },
    include: PROJECTE_IMATGE_RESUM_INCLUDE,
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(cursor && ID_RE.test(cursor) ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const pagina = rows.slice(0, limit);
  const body: LlistaProjectesImatgeResponse = {
    projectes: pagina.map((row) => projecteImatgeResum(row, ctx)),
    seguent: rows.length > limit ? pagina[pagina.length - 1].id : null,
  };
  return NextResponse.json(body);
}

/**
 * POST /api/altaveu/imatge/projectes — crea un projecte buit (`nou`), des d'una
 * plantilla del sistema (`plantilla`) o amb un document fet (`document`).
 */
export async function POST(req: NextRequest) {
  const r = await requireAltaveuApi("EDIT");
  if (!r.ok) return r.response;
  const { ctx, session } = r;
  const parsed = crearProjecteImatgeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION", 400);
  const b = parsed.data;

  let espaiId: string | null = null;
  if (b.espaiSlug) {
    espaiId = espaiPerSlug(ctx, b.espaiSlug);
    if (!espaiId) return errorResponse("Espai no trobat", "NOT_FOUND", 404);
  }
  if (!potCrear(ctx, espaiId)) return errorResponse("No pots crear projectes en aquest àmbit", "FORBIDDEN", 403);

  // Marca: visible i del mateix àmbit (o sense àmbit)
  let marca: MarcaImatge | null = null;
  if (b.marcaId) {
    const m = await prisma.videoMarca.findUnique({ where: { id: b.marcaId } });
    if (!m || !esVisibleMarcaPlantilla(ctx, m)) return errorResponse("Marca no trobada", "NOT_FOUND", 404);
    if (m.espaiMunicipalId && espaiId && m.espaiMunicipalId !== espaiId) return NextResponse.json({ error: "La marca és d'un altre espai", code: "AMBIT_INCOMPATIBLE" }, { status: 422 });
    if (m.espaiMunicipalId && !espaiId) espaiId = m.espaiMunicipalId;
    marca = marcaImatgeDe({ id: m.id, nom: m.nom, dades: marcaDe(m.dades), imatge: m.imatge });
  }

  let doc: DocumentImatge;
  let origen: OrigenProjecteImatge = "MANUAL";
  let plantillaId: string | null = null;
  if (b.document !== undefined) {
    const p = provaDocument(b.document);
    if (!p.ok) return NextResponse.json({ error: "Document invàlid", code: p.codi ?? "DOCUMENT", errors: p.errors }, { status: 422 });
    doc = p.document;
    origen = "IMPORTACIO";
  } else if (b.plantilla) {
    const def = plantillaReg(b.plantilla.id);
    if (!def) return errorResponse("Plantilla no trobada", "NOT_FOUND", 404);
    doc = def.crea({ marca, valors: b.plantilla.valors, mida: b.plantilla.mida });
    origen = "PLANTILLA";
    plantillaId = def.id;
  } else {
    const n = b.nou ?? { amplada: 1080, alcada: 1080 };
    doc = documentNou({ ...n, fons: n.fons === "transparent" ? null : n.fons === "negre" ? NEGRE : BLANC });
  }
  const reg = validaDocumentRegistres(doc);
  if (reg.errors.length) return NextResponse.json({ error: "Document invàlid", code: "REGISTRE", errors: reg.errors }, { status: 422 });

  const refs = await comprovaReferencies(ctx, doc, { id: null, espaiMunicipalId: espaiId });
  if (!refs.ok) return NextResponse.json({ error: "Referències invàlides", code: refs.codi, detall: refs.detall }, { status: refs.status });
  const ambitFinal = refs.espaiMunicipalId;
  if (ambitFinal !== espaiId && !potCrear(ctx, ambitFinal)) return errorResponse("No pots crear projectes en aquest àmbit", "FORBIDDEN", 403);
  const permeses = visibilitatsPermeses(ctx, ambitFinal);
  const visibilitat = b.visibilitat && permeses.includes(b.visibilitat) ? b.visibilitat : ambitFinal ? "ESPAI" : "PRIVAT";

  const row = await prisma.$transaction(async (tx) => {
    const p = await tx.imatgeProjecte.create({
      data: {
        titol: b.titol || "Imatge sense títol",
        propietariId: ctx.userId,
        espaiMunicipalId: ambitFinal,
        visibilitat,
        origenTipus: origen,
        document: doc as unknown as Prisma.InputJsonValue,
        documentHash: hashDocument(doc),
        marcaId: marca?.id ?? null,
        plantillaId,
        editorId: ctx.userId,
        editatAt: new Date(),
        ...desnormalitza(doc),
      },
      include: PROJECTE_IMATGE_DETALL_INCLUDE,
    });
    await sincronitzaRecursosImatge(tx, p.id, refs.recursIds);
    return p;
  });
  await audit(auditAltaveuParams(session, req, { action: "ALTAVEU_PROJECTE_CREATE", resource: "altaveu-imatge", resourceId: row.id, espaiId: ambitFinal, details: { origen } })).catch(() => {});
  return NextResponse.json(projecteImatgeDetall(row, ctx, reg.avisos), { status: 201 });
}
