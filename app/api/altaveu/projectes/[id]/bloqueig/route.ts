import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import type { BloqueigEstat } from "@/lib/altaveu/api-v3";
import { requireProjecte } from "@/lib/altaveu/acces";
import { auditAltaveuParams } from "@/lib/altaveu/db";
import { SESSIO_RE, bloqueigVigent, resolBloqueig, type EstatBloqueigBd } from "@/lib/altaveu/colaboracio/regles";
import { nomsUsuaris } from "@/lib/altaveu/colaboracio/servidor";

type Params = { params: { id: string } };

export const dynamic = "force-dynamic";

const SELECT = { bloqueigUsuariId: true, bloqueigSessio: true, bloqueigFins: true } as const;

async function estat(b: EstatBloqueigBd, userId: string, sessio: string | null): Promise<BloqueigEstat> {
  if (!bloqueigVigent(b)) return { usuari: null, meu: false, fins: null };
  const noms = await nomsUsuaris([b.bloqueigUsuariId]);
  return {
    usuari: { id: b.bloqueigUsuariId!, name: noms.get(b.bloqueigUsuariId!) ?? "" },
    meu: !!sessio && b.bloqueigUsuariId === userId && b.bloqueigSessio === sessio,
    fins: b.bloqueigFins!.toISOString(),
  };
}

/** GET /api/altaveu/projectes/[id]/bloqueig?sessio= — qui l'està editant (lectors inclosos). */
export async function GET(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "VIEW");
  if (!r.ok) return r.response;
  const b = await prisma.videoProjecte.findUnique({ where: { id: r.projecte.id }, select: SELECT });
  if (!b) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
  const sessio = req.nextUrl.searchParams.get("sessio");
  return NextResponse.json(await estat(b, r.ctx.userId, sessio && SESSIO_RE.test(sessio) ? sessio : null));
}

const schema = z.object({ sessio: z.string().regex(SESSIO_RE), allibera: z.boolean().optional(), pren: z.boolean().optional() });

/**
 * POST /api/altaveu/projectes/[id]/bloqueig { sessio, allibera?, pren? } —
 * batec del bloqueig suau (G4). Només qui pot editar. Si un altre el té,
 * respon 200 amb `meu: false` (la UI passa a mode lectura); `pren: true`
 * (confirmat a la UI) el pren i queda a l'auditoria.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireProjecte(params.id, "EDIT");
  if (!r.ok) return r.response;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Sessió no vàlida", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const id = r.projecte.id;
  for (let intent = 0; intent < 3; intent++) {
    const actual = await prisma.videoProjecte.findUnique({ where: { id }, select: SELECT });
    if (!actual) return errorResponse("Projecte no trobat", "NOT_FOUND", 404);
    const res = resolBloqueig(actual, { userId: r.ctx.userId, sessio: d.sessio, allibera: d.allibera, pren: d.pren });
    if (res.tipus === "ocupat" || res.tipus === "res") return NextResponse.json(await estat(res.tipus === "ocupat" ? res.actual : actual, r.ctx.userId, d.sessio));
    // Escriptura condicional (compare-and-set) per no trepitjar un batec d'una altra sessió
    const u = await prisma.videoProjecte.updateMany({
      where: { id, bloqueigUsuariId: actual.bloqueigUsuariId, bloqueigSessio: actual.bloqueigSessio, bloqueigFins: actual.bloqueigFins },
      data: res.nou,
    });
    if (!u.count) continue;
    const altre = bloqueigVigent(actual) && (actual.bloqueigUsuariId !== r.ctx.userId || actual.bloqueigSessio !== d.sessio);
    if (res.tipus === "concedit" && d.pren && altre) {
      await audit(
        auditAltaveuParams(r.session, req, {
          action: "ALTAVEU_BLOQUEIG_PREN",
          resource: "VideoProjecte",
          resourceId: id,
          espaiId: r.projecte.espaiMunicipalId,
          details: { anterior: actual.bloqueigUsuariId },
        }),
      );
    }
    return NextResponse.json(await estat(res.nou, r.ctx.userId, d.sessio));
  }
  return errorResponse("No s'ha pogut actualitzar el bloqueig", "CONFLICT", 409);
}
