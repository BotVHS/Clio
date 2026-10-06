import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { aturaCampanya, configuraCampanya, encuaLot, iniciaCampanya, resumEspai } from "@/lib/parlament-transcripcio-ia";
import { encuaRevisionsLot, resumRevisions } from "@/lib/parlament-transcripcio-revisio";

type Params = { params: { slug: string } };

/**
 * Transcripció pròpia amb IA dels vídeos del Ple i de les comissions — accions
 * en bloc (Configuració → Sincronització / IA).
 *
 *   GET → resum (pendents, en curs, fets, errors, hores d'àudio, candidats sense
 *         torns del Canal), les dues campanyes (Ple i comissions: estat, límit
 *         diari, progrés i hores estimades) i les revisions amb Qwen.
 *   POST {} | { max }                         → «Transcriu en bloc» els vídeos sense torns del Canal (sincronitzacio.executar)
 *   POST { accio: "campanya", ambit: PLE|COMISSIONS, operacio: inicia|pausa|repren|cancella|configura,
 *          maxHoresDia?: number|null, revisaQwen?: boolean }               (configuracio.transcripcio_ia)
 *   POST { accio: "revisa", ambit?: PLE|COMISSIONS|null, auto?: boolean, refes?: boolean }
 *        → «Corregir i identificar parlants amb Qwen» de totes les transcripcions de l'àmbit (configuracio.transcripcio_ia)
 */
export async function GET(_req: Request, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["sincronitzacio.veure", "configuracio.transcripcio_ia"]);
  if (!perm.ok) return perm.response;
  const [resum, revisio] = await Promise.all([resumEspai(perm.access.espai.id), resumRevisions(perm.access.espai.id)]);
  return NextResponse.json({ ...resum, revisio });
}

const ambit = z.enum(["PLE", "COMISSIONS"]);
const postSchema = z.union([
  z.object({
    accio: z.literal("campanya"),
    ambit,
    operacio: z.enum(["inicia", "pausa", "repren", "cancella", "configura"]),
    maxHoresDia: z.number().int().min(1).max(240).nullable().optional(),
    revisaQwen: z.boolean().optional(),
  }),
  z.object({ accio: z.literal("revisa"), ambit: ambit.nullable().optional(), auto: z.boolean().optional(), refes: z.boolean().optional() }),
  z.object({ accio: z.literal("lot").optional(), max: z.number().int().min(1).max(100).optional() }),
]);

export async function POST(req: NextRequest, { params }: Params) {
  const parsed = postSchema.safeParse((await req.json().catch(() => ({}))) ?? {});
  const accio = parsed.success && "accio" in parsed.data ? parsed.data.accio : undefined;
  const perm = await requireParlamentApi(params.slug, accio === "campanya" || accio === "revisa" ? "configuracio.transcripcio_ia" : "sincronitzacio.executar");
  if (!perm.ok) return perm.response;
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const d = parsed.data;

  if ("accio" in d && d.accio === "campanya") {
    if (d.operacio === "inicia" || d.operacio === "repren") {
      const estat = await resumEspai(espaiId);
      if (!estat.disponible) return errorResponse(estat.motiu ?? "La transcripció amb IA no està configurada", "VALIDATION_ERROR", 409);
    }
    let r: Record<string, unknown>;
    if (d.operacio === "inicia" || d.operacio === "repren") {
      r = await iniciaCampanya(espaiId, d.ambit, { maxHoresDia: d.maxHoresDia, revisaQwen: d.revisaQwen, creadaPer: perm.session.user.id });
    } else if (d.operacio === "pausa" || d.operacio === "cancella") {
      r = await aturaCampanya(espaiId, d.ambit, d.operacio === "pausa" ? "PAUSA" : "CANCELLA");
    } else {
      if (!(await configuraCampanya(espaiId, d.ambit, { maxHoresDia: d.maxHoresDia, revisaQwen: d.revisaQwen }))) return errorResponse("Aquesta campanya encara no s'ha engegat", "NOT_FOUND", 404);
      r = { ok: true };
    }
    await auditParlament(perm, req, {
      action: "PARLAMENT_TRANSCRIPCIO_IA_CAMPANYA", resource: "ParlamentTranscripcioIaCampanya",
      details: { ambit: d.ambit, operacio: d.operacio, maxHoresDia: d.maxHoresDia ?? null, revisaQwen: d.revisaQwen ?? null, ...r },
    });
    return NextResponse.json({ ok: true, ...r }, { status: 202 });
  }

  if ("accio" in d && d.accio === "revisa") {
    const rv = await resumRevisions(espaiId);
    if (!rv.disponible) return errorResponse(rv.motiu ?? "Qwen no està configurat", "VALIDATION_ERROR", 409);
    const r = await encuaRevisionsLot(espaiId, { ambit: d.ambit ?? null, auto: d.auto ?? true, refes: !!d.refes, disparadaPer: perm.session.user.id });
    await auditParlament(perm, req, { action: "PARLAMENT_TRANSCRIPCIO_IA_REVISIO", resource: "ParlamentTranscripcioIa", details: { lot: true, ambit: d.ambit ?? null, auto: d.auto ?? true, refes: !!d.refes, ...r } });
    return NextResponse.json({ ok: true, ...r }, { status: 202 });
  }

  const estat = await resumEspai(espaiId);
  if (!estat.disponible) return errorResponse(estat.motiu ?? "La transcripció amb IA no està configurada", "VALIDATION_ERROR", 409);
  const r = await encuaLot(espaiId, { max: ("max" in d ? d.max : undefined) ?? 20, disparadaPer: perm.session.user.id, diesEspera: 1, origen: "MANUAL" });
  await auditParlament(perm, req, { action: "PARLAMENT_TRANSCRIPCIO_IA_RUN", resource: "ParlamentTranscripcioIa", details: { font: "transcripcio-ia", lot: true, ...r } });
  return NextResponse.json({ ok: true, ...r }, { status: 202 });
}
