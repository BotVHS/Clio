import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { potParlament, requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { cancellaFeines, desaConfigAnalisi, encuaFaseEspai, encuaLotAnalisi, resumAnalisi } from "@/lib/parlament-plens-ia-worker";

type Params = { params: { slug: string } };

/**
 * Anàlisi IA de les sessions — accions de l'espai (Configuració).
 *
 *   GET  → resum: configuració automàtica, model, feines per àmbit, propostes pendents,
 *          límit diari i feines recents (plens.veure o comissions.veure)
 *   POST { accio: "lot", ambit: PLE|COMISSIONS, refes? }   «Analitza tots els plens transcrits» / «Analitza les comissions»
 *        { accio: "multi" }                                 «Anàlisi transversal»                 (plens.analitzar)
 *        { accio: "seguiment" }                             «Seguiment de compromisos»            (plens.analitzar)
 *        { accio: "cancella", ambit?, fase?, feinaId? }      cancel·la les feines a la cua o en curs
 *        { accio: "config", auto?: { ple?, comissions? }, maxDia?: number | null }
 *   (lot i cancel·lació d'un àmbit: plens.analitzar o comissions.analitzar segons l'àmbit)
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const r = await resumAnalisi(perm.access.espai.id);
  return NextResponse.json(
    { ...r, pot: { ple: potParlament(perm.access, "plens.analitzar"), comissions: potParlament(perm.access, "comissions.analitzar") } },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

const ambit = z.enum(["PLE", "COMISSIONS"]);
const postSchema = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("lot"), ambit, refes: z.boolean().optional() }),
  z.object({ accio: z.literal("multi") }),
  z.object({ accio: z.literal("seguiment") }),
  z.object({ accio: z.literal("cancella"), ambit: ambit.optional(), fase: z.enum(["SESSIO", "MULTI", "SEGUIMENT"]).optional(), feinaId: z.string().min(10).max(40).optional() }),
  z.object({
    accio: z.literal("config"),
    auto: z.object({ ple: z.boolean().optional(), comissions: z.boolean().optional() }).optional(),
    maxDia: z.number().int().min(1).max(1000).nullable().optional(),
  }),
]);

export async function POST(req: NextRequest, { params }: Params) {
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  const perm = await requireParlamentApi(params.slug, ["plens.analitzar", "comissions.analitzar"]);
  if (!perm.ok) return perm.response;
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const d = parsed.data;
  const espaiId = perm.access.espai.id;
  const accioAmbit = (a: "PLE" | "COMISSIONS") => (a === "PLE" ? "plens.analitzar" : "comissions.analitzar");
  const denegat = () => errorResponse("No tens permís per analitzar aquest tipus de sessió", "FORBIDDEN", 403);

  if (d.accio === "lot") {
    if (!potParlament(perm.access, accioAmbit(d.ambit))) return denegat();
    const r = await encuaLotAnalisi(espaiId, d.ambit, { disparadaPer: perm.session.user.id, refes: !!d.refes });
    await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_RUN", resource: "ParlamentAnalisiFeina", details: { lot: true, ambit: d.ambit, refes: !!d.refes, ...r } });
    return NextResponse.json({ ok: true, ...r }, { status: 202 });
  }
  if (d.accio === "multi" || d.accio === "seguiment") {
    if (!potParlament(perm.access, "plens.analitzar")) return denegat();
    const fase = d.accio === "multi" ? "MULTI" : "SEGUIMENT";
    const r = await encuaFaseEspai(espaiId, fase, perm.session.user.id);
    await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_RUN", resource: "ParlamentAnalisiFeina", resourceId: r.feinaId, details: { fase, motiu: r.motiu } });
    if (!r.feinaId) return errorResponse(r.motiu ?? "No es pot llançar", "VALIDATION_ERROR", 409);
    return NextResponse.json({ ok: true, ...r }, { status: 202 });
  }
  if (d.accio === "cancella") {
    // Una feina concreta: l'àmbit de la feina; sense àmbit (transversal, seguiment o totes): plens.analitzar
    const f = d.feinaId ? await prisma.parlamentAnalisiFeina.findFirst({ where: { id: d.feinaId, espaiId }, select: { ambit: true } }) : null;
    if (d.feinaId && !f) return errorResponse("Feina no trobada", "NOT_FOUND", 404);
    const amb = (f?.ambit ?? d.ambit) as "PLE" | "COMISSIONS" | undefined | null;
    if (!potParlament(perm.access, amb ? accioAmbit(amb) : "plens.analitzar")) return denegat();
    const n = await cancellaFeines(espaiId, { ambit: d.ambit, fase: d.fase, feinaId: d.feinaId });
    await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_CANCEL", resource: "ParlamentAnalisiFeina", resourceId: d.feinaId ?? null, details: { ambit: d.ambit ?? null, fase: d.fase ?? null, cancellades: n } });
    return NextResponse.json({ ok: true, cancellades: n });
  }
  // config
  if (d.auto?.ple !== undefined && !potParlament(perm.access, "plens.analitzar")) return denegat();
  if (d.auto?.comissions !== undefined && !potParlament(perm.access, "comissions.analitzar")) return denegat();
  if (d.maxDia !== undefined && !potParlament(perm.access, "plens.analitzar")) return denegat();
  const abans = (await resumAnalisi(espaiId)).config;
  const config = await desaConfigAnalisi(espaiId, { auto: d.auto, maxDia: d.maxDia });
  await auditParlament(perm, req, {
    action: "PARLAMENT_ANALISI_IA_CONFIG", resource: "EspaiParlamentari", resourceId: espaiId,
    details: { autoPle: `${abans.auto.ple}→${config.auto.ple}`, autoComissions: `${abans.auto.comissions}→${config.auto.comissions}`, maxDia: `${abans.maxDia}→${config.maxDia}` },
  });
  return NextResponse.json({ ok: true, config });
}
