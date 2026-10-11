import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import type { CorreccioTranscripcio } from "@/lib/altaveu/edicio";

export const dynamic = "force-dynamic";

interface PropostaCorreccio {
  id: string;
  recursId: string;
  recursNom: string;
  pleId: string | null;
  estat: string;
  autor: { id: string; name: string } | null;
  createdAt: string;
  revisatAt: string | null;
  correccions: CorreccioTranscripcio[];
}

/**
 * GET /api/altaveu/correccions?espai=<slug>&estat=PROPOSADA — A4: propostes
 * de correcció dels plens d'un espai, per a qui hi té permís d'edició de plens
 * (la revisió es fa amb PATCH /api/altaveu/correccions/[id]).
 */
export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("espai") ?? "";
  if (!slug) return errorResponse("Falta l'espai", "VALIDATION_ERROR", 400);
  const g = await requireMunicipiApi(slug, "plens", "EDIT");
  if (!g.ok) return g.response;
  const estat = req.nextUrl.searchParams.get("estat");
  const recursos = await prisma.videoRecurs.findMany({ where: { espaiMunicipalId: g.access.espai.id, origenTipus: "PLE_MUNICIPAL" }, select: { id: true, nom: true, pleId: true } });
  if (!recursos.length) return NextResponse.json({ propostes: [] });
  const perId = new Map(recursos.map((r) => [r.id, r]));
  const files = await prisma.videoCorreccioTranscripcio.findMany({
    where: { recursId: { in: recursos.map((r) => r.id) }, ...(estat && ["PROPOSADA", "ACCEPTADA", "REBUTJADA"].includes(estat) ? { estat } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const autors = await prisma.user.findMany({ where: { id: { in: Array.from(new Set(files.map((f) => f.autorId).filter((x): x is string => !!x))) } }, select: { id: true, name: true } });
  const nom = new Map(autors.map((a) => [a.id, a.name ?? ""]));
  const propostes: PropostaCorreccio[] = files.map((f) => ({
    id: f.id,
    recursId: f.recursId,
    recursNom: perId.get(f.recursId)?.nom ?? "",
    pleId: perId.get(f.recursId)?.pleId ?? null,
    estat: f.estat,
    autor: f.autorId ? { id: f.autorId, name: nom.get(f.autorId) ?? "" } : null,
    createdAt: f.createdAt.toISOString(),
    revisatAt: f.revisatAt?.toISOString() ?? null,
    correccions: Array.isArray(f.correccions) ? (f.correccions as unknown as CorreccioTranscripcio[]) : [],
  }));
  return NextResponse.json({ propostes });
}
