import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";

interface PropostaInput {
  filename: string;
  numero: string;
  data: string;
  titol: string;
  estat: "PRESENTADA" | "APROVADA" | "REBUTJADA" | "PENDENT";
  estructura: {
    referencia: string | null;
    presentador: string | null;
    carrec: string | null;
    comissio: string | null;
    articles: string | null;
    tipusDocument: string;
    tramRelacionat: string | null;
    titolPrincipal: string;
    subpropostes: Array<{
      numero: string | null;
      titol: string;
      exposicioMotius: string[];
      acords: Array<{ numero: string; text: string }>;
      destinatari: string | null;
    }>;
    data: string | null;
    signatari: string | null;
    resum: string;
    temesPrincipals: string[];
    tags: string[];
  };
}

interface ImportPayload {
  propostes: PropostaInput[];
  replaceExisting?: boolean;
}

/** Reconstrueix el text "contingut" a partir de l'estructura (per a la cerca full-text i embeddings). */
function buildContingut(p: PropostaInput): string {
  const parts: string[] = [];
  if (p.estructura.referencia) parts.push(`Ref.: ${p.estructura.referencia}`);
  parts.push("A LA MESA DEL PARLAMENT");
  if (p.estructura.presentador) {
    const carrec = p.estructura.carrec ? `, ${p.estructura.carrec}` : "";
    const articles = p.estructura.articles ? `d'acord amb els articles ${p.estructura.articles} del Reglament del Parlament` : "";
    parts.push(`${p.estructura.presentador}${carrec}, ${articles}, presenta la següent proposta de resolució.`);
  }
  if (p.estructura.tramRelacionat) parts.push(`Tram relacionat: ${p.estructura.tramRelacionat}`);
  parts.push("");

  for (const sp of p.estructura.subpropostes) {
    if (sp.numero) parts.push(`PROPOSTA DE RESOLUCIÓ ${sp.numero}`);
    if (sp.titol) parts.push(sp.titol);
    parts.push("");
    if (sp.exposicioMotius?.length) {
      parts.push("Exposició de motius");
      parts.push("");
      sp.exposicioMotius.forEach((para) => { parts.push(para); parts.push(""); });
    }
    if (sp.acords?.length) {
      const dest = sp.destinatari || "El Parlament de Catalunya insta el Govern a";
      parts.push(`${dest}:`);
      parts.push("");
      sp.acords.forEach((a) => { parts.push(`${a.numero}. ${a.text}`); parts.push(""); });
    }
    parts.push("");
  }
  if (p.estructura.data && p.estructura.signatari) {
    parts.push(`Palau del Parlament, ${p.estructura.data}`);
    parts.push(p.estructura.signatari);
    if (p.estructura.carrec) parts.push(p.estructura.carrec);
  }
  return parts.join("\n");
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN") return errorResponse("No autoritzat", "FORBIDDEN", 403);

  let payload: ImportPayload;
  try {
    payload = await req.json();
  } catch {
    return errorResponse("JSON invàlid", "BAD_REQUEST", 400);
  }

  if (!Array.isArray(payload?.propostes)) {
    return errorResponse("Cal un camp 'propostes' (array)", "VALIDATION_ERROR", 400);
  }

  const results: { filename: string; ok: boolean; id?: string; action?: "created" | "updated"; error?: string }[] = [];
  const replaceExisting = !!payload.replaceExisting;

  for (const p of payload.propostes) {
    try {
      if (!p.estructura) {
        results.push({ filename: p.filename, ok: false, error: "Sense estructura" });
        continue;
      }
      const data = p.data ? new Date(p.data) : new Date();
      const contingut = buildContingut(p);

      // Check if exists by fitxerNom
      const existing = await prisma.propostaResolucio.findFirst({ where: { fitxerNom: p.filename } });

      let saved;
      let action: "created" | "updated";

      if (existing && replaceExisting) {
        saved = await prisma.propostaResolucio.update({
          where: { id: existing.id },
          data: {
            titol: p.titol,
            numero: p.numero || null,
            data,
            resum: p.estructura.resum || null,
            contingut,
            tags: Array.isArray(p.estructura.tags) ? p.estructura.tags : [],
            temesPrincipals: Array.isArray(p.estructura.temesPrincipals) ? p.estructura.temesPrincipals : [],
            estat: p.estat || "PRESENTADA",
            estructura: p.estructura as unknown as import("@prisma/client").Prisma.InputJsonValue,
            processedAt: new Date(),
          },
        });
        action = "updated";
      } else if (existing) {
        results.push({ filename: p.filename, ok: false, error: "Ja existeix (usa replaceExisting=true)" });
        continue;
      } else {
        saved = await prisma.propostaResolucio.create({
          data: {
            titol: p.titol,
            numero: p.numero || null,
            data,
            resum: p.estructura.resum || null,
            contingut,
            tags: Array.isArray(p.estructura.tags) ? p.estructura.tags : [],
            temesPrincipals: Array.isArray(p.estructura.temesPrincipals) ? p.estructura.temesPrincipals : [],
            estat: p.estat || "PRESENTADA",
            fitxerNom: p.filename,
            autorId: session.user.id,
            estructura: p.estructura as unknown as import("@prisma/client").Prisma.InputJsonValue,
            processedAt: new Date(),
          },
        });
        action = "created";
      }

      try { await indexPropostaResolucio(saved); } catch (e) { logger.warn({ err: String(e) }, "Meilisearch failed"); }

      results.push({ filename: p.filename, ok: true, id: saved.id, action });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.error({ err: errMsg, filename: p.filename }, "Import PR failed");
      results.push({ filename: p.filename, ok: false, error: errMsg });
    }
  }

  const created = results.filter((r) => r.ok && r.action === "created").length;
  const updated = results.filter((r) => r.ok && r.action === "updated").length;
  const errors = results.filter((r) => !r.ok).length;

  return NextResponse.json({ created, updated, errors, total: results.length, results });
}
