import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { indexPropostaResolucio, removePropostaResolucio } from "@/lib/meilisearch";
import { logger } from "@/lib/logger";
import { hasPermission } from "@/lib/permissions";
import {
  buildPropostaEstructura,
  buildContingutProposta,
  buildContingutDoc,
  type DocEstructura,
} from "@/lib/propostes-grups";
import type { Prisma } from "@prisma/client";

interface PropostaInput {
  filename: string;
  numero: string;
  data: string;
  titol: string;
  estat: "PRESENTADA" | "APROVADA" | "REBUTJADA" | "PENDENT";
  estructura: DocEstructura;
}

interface ImportPayload {
  propostes: PropostaInput[];
  replaceExisting?: boolean;
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.sistema", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  let payload: ImportPayload;
  try {
    payload = await req.json();
  } catch {
    return errorResponse("JSON invàlid", "BAD_REQUEST", 400);
  }

  if (!Array.isArray(payload?.propostes)) {
    return errorResponse("Cal un camp 'propostes' (array)", "VALIDATION_ERROR", 400);
  }

  const results: { filename: string; ok: boolean; id?: string; action?: "created" | "updated"; propostes?: number; error?: string }[] = [];
  const replaceExisting = !!payload.replaceExisting;

  for (const p of payload.propostes) {
    try {
      if (!p.estructura) {
        results.push({ filename: p.filename, ok: false, error: "Sense estructura" });
        continue;
      }

      const doc = p.estructura;
      const subs = Array.isArray(doc.subpropostes) && doc.subpropostes.length > 0
        ? doc.subpropostes
        : [{ numero: null, titol: p.titol || doc.titolPrincipal, exposicioMotius: [], acords: [], destinatari: null }];
      doc.subpropostes = subs;
      if (!doc.titolPrincipal) doc.titolPrincipal = p.titol;

      const total = subs.length;
      const grouped = total > 1;
      const data = p.data ? new Date(p.data) : new Date();
      const numero = p.numero || doc.referencia || null;
      const estat = p.estat || "PRESENTADA";

      // Existents (àncora + subdivisions) pel mateix fitxer
      const existing = await prisma.propostaResolucio.findMany({
        where: { fitxerNom: p.filename },
        select: { id: true },
      });

      if (existing.length > 0 && !replaceExisting) {
        results.push({ filename: p.filename, ok: false, error: "Ja existeix (usa replaceExisting=true)" });
        continue;
      }
      if (existing.length > 0 && replaceExisting) {
        for (const e of existing) await removePropostaResolucio(e.id).catch(() => null);
        await prisma.propostaResolucio.deleteMany({ where: { fitxerNom: p.filename } });
      }

      const grupId = grouped ? randomUUID() : null;
      const grupTitol = grouped ? (doc.titolPrincipal || null) : null;

      let anchorId: string | undefined;
      for (let i = 0; i < total; i++) {
        const ei = buildPropostaEstructura(doc, i);
        const row = await prisma.propostaResolucio.create({
          data: {
            titol: ei.titol,
            numero,
            data,
            resum: doc.resum || null,
            // L'àncora conserva el text COMPLET del document (per a reprocessaments); les
            // subdivisions, el seu propi text.
            contingut: i === 0 ? buildContingutDoc(doc) : buildContingutProposta(ei),
            tags: ei.tags,
            temesPrincipals: ei.temesPrincipals,
            estat,
            fitxerNom: p.filename,
            autorId: session.user.id,
            estructura: ei as unknown as Prisma.InputJsonValue,
            processedAt: new Date(),
            grupId,
            grupTitol,
            grupOrdre: grouped ? i + 1 : null,
            esSubdivisio: i > 0,
          },
        });
        if (i === 0) anchorId = row.id;
        try { await indexPropostaResolucio(row); } catch (e) { logger.warn({ err: String(e) }, "Meilisearch failed"); }
      }

      results.push({
        filename: p.filename,
        ok: true,
        id: anchorId,
        action: existing.length > 0 ? "updated" : "created",
        propostes: total,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logger.error({ err: errMsg, filename: p.filename }, "Import PR failed");
      results.push({ filename: p.filename, ok: false, error: errMsg });
    }
  }

  const created = results.filter((r) => r.ok && r.action === "created").length;
  const updated = results.filter((r) => r.ok && r.action === "updated").length;
  const errors = results.filter((r) => !r.ok).length;
  const propostes = results.reduce((a, r) => a + (r.propostes ?? 0), 0);

  return NextResponse.json({ created, updated, errors, propostes, total: results.length, results });
}
