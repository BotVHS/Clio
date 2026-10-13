import { type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, calcul, foraAbast, guarda, noTrobat, potVeureAmbit } from "@/lib/atles-api";
import { agregatDeAmbit, filesTaula } from "@/lib/atles-agregats";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import { comarcaPerCodi, vegueriaPerCodi } from "@/lib/territori-catalunya";
import { vistaAlerta, vistaOrganResum } from "@/lib/atles-vistes";
import { informePdf } from "@/lib/atles-export";
import { potVeure } from "@/lib/atles-privacitat";

export const dynamic = "force-dynamic";

/**
 * GET /api/atles/exportar/informe?ambit=D24 — informe PDF d'una comarca/demarcació (o
 * vegueria, districte, Catalunya): KPI, òrgans del nivell, municipis i alertes. Auditat.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.exportar", "EDIT");
  if (!g.ok) return g.response;
  const ambit = req.nextUrl.searchParams.get("ambit") ?? "";
  if (!esAmbitIdValid(ambit)) return errorResponse("Àmbit no vàlid", "VALIDATION_ERROR", 400);
  const { inst, ctx, alertes, radar } = await calcul();
  const a = ctx.ambits.get(ambit);
  if (!a) return noTrobat("Àmbit");
  if (!potVeureAmbit(g.ctx, ambit)) return foraAbast();
  const opcions = { perm: g.ctx.perm, abast: g.ctx.abast, alertes, radar, persones: inst.persones, nomComarca: (c: string | null | undefined) => (c ? comarcaPerCodi(c)?.nom ?? null : null) };
  const dins = new Set(ctx.arbre.descendents(ambit));
  const tipusUnitat = a.tipus === "DISTRICTE" || a.tipus === "MUNICIPI" ? "BARRI" : "MUNICIPI";
  const unitats = [...dins].filter((id) => ctx.ambits.get(id)?.tipus === tipusUnitat && potVeureAmbit(g.ctx, id));
  const organs = potVeure(g.ctx.perm.organs) ? (ctx.ix.organsPerAmbit.get(ambit) ?? []).map((o) => vistaOrganResum(ctx, o.id)!).filter(Boolean) : [];
  const vegueria = a.vegueriaCodi ? vegueriaPerCodi(a.vegueriaCodi)?.nom : null;
  const u = await prisma.user.findUnique({ where: { id: g.ctx.userId }, select: { name: true } });
  const pdf = await informePdf({
    titol: `Atles d'implantació · ${a.nom}`,
    subtitol: [a.tipus === "DEMARCACIO" ? "Comarca / demarcació" : a.tipus.toLowerCase(), vegueria ? `Vegueria ${vegueria}` : null, a.poblacio ? `${a.poblacio.toLocaleString("ca-ES")} hab.` : null, inst.dades.eleccio ? `Elecció: ${inst.dades.eleccio.nom}` : null].filter(Boolean).join(" · "),
    agregat: agregatDeAmbit(ctx, ambit, opcions),
    organs,
    municipis: filesTaula(ctx, unitats, opcions).sort((x, y) => (y.poblacio ?? 0) - (x.poblacio ?? 0)),
    alertes: alertes.filter((x) => x.ambitId && dins.has(x.ambitId) && potVeureAmbit(g.ctx, x.ambitId)).map((x) => vistaAlerta(x, ctx.ambits)),
    generatPer: u?.name ?? null,
  });
  await auditAtles(g.ctx, "ATLES_INFORME_PDF", "AtlesAmbit", ambit, { unitats: unitats.length });
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="atles-informe-${ambit.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.pdf"`, "Cache-Control": "no-store" } });
}
