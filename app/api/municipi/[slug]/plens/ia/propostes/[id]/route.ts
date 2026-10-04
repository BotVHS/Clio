import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { auditMunicipi } from "@/lib/municipi-audit";
import { potRevisarAnalisis } from "@/lib/municipi-plens-ia-access";
import { acceptarProposta, AnalisiError, detallProposta, rebutjarProposta } from "@/lib/municipi-plens-ia-server";

type Params = { params: { slug: string; id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  const d = await detallProposta(perm.access.espai.id, params.id);
  if (!d) return errorResponse("No trobat", "NOT_FOUND", 404);
  return NextResponse.json(d);
}

const schema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("acceptar") }),
  z.object({ accio: z.literal("rebutjar"), motiu: z.string().trim().min(3, "Indica el motiu del rebuig").max(2000) }),
]);

/** Acceptar o rebutjar una proposta en quarantena. */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "plens", "VIEW");
  if (!perm.ok) return perm.response;
  if (!potRevisarAnalisis(perm.access)) return errorResponse("No tens permís per validar anàlisis IA", "FORBIDDEN", 403);
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(parsed.error.issues[0]?.message ?? "Dades no vàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;

  try {
    if (parsed.data.accio === "acceptar") await acceptarProposta(espaiId, params.id, perm.session.user.id);
    else await rebutjarProposta(espaiId, params.id, perm.session.user.id, parsed.data.motiu);
  } catch (e) {
    if (e instanceof AnalisiError) {
      await auditMunicipi(perm, req, {
        action: parsed.data.accio === "acceptar" ? "MUNICIPI_ANALISI_ACCEPT" : "MUNICIPI_ANALISI_REJECT",
        resource: "MunicipiAnalisiProposta", resourceId: params.id,
        details: { motiu: e.message.slice(0, 120) }, outcome: "FAILURE",
      });
      return errorResponse(e.message, "CONFLICT", e.status);
    }
    throw e;
  }
  const d = await detallProposta(espaiId, params.id);
  // Correccions de transcripció: refà l'índex de cerca del ple
  if (parsed.data.accio === "acceptar" && d?.fase === "TRANSCRIPCIO" && d.pleId) {
    const pleId = d.pleId;
    void import("@/lib/municipi-plens-index").then((m) => m.encuarIndexacio(pleId)).catch(() => null);
  }
  await auditMunicipi(perm, req, {
    action: parsed.data.accio === "acceptar" ? "MUNICIPI_ANALISI_ACCEPT" : "MUNICIPI_ANALISI_REJECT",
    resource: "MunicipiAnalisiProposta", resourceId: params.id,
    details: { fase: d?.fase ?? null, pleId: d?.pleId ?? null },
    severity: parsed.data.accio === "acceptar" ? "INFO" : "WARN",
  });
  return NextResponse.json(d);
}
