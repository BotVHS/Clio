import { type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { auditAtles, calcul, foraAbast, guarda, potVeureAmbit } from "@/lib/atles-api";
import { agregats, filesTaula } from "@/lib/atles-agregats";
import { esAmbitIdValid } from "@/lib/atles-ambits";
import { comarcaPerCodi, vegueriaPerCodi } from "@/lib/territori-catalunya";
import { includeCandidatura, vistaAlerta, vistaCandidaturaResum, vistaOrganResum } from "@/lib/atles-vistes";
import { aCsv, aXlsx, AVIS_RGPD, taulaAgregats, taulaAlertes, taulaCandidatures, taulaMunicipis, taulaOrgans, type Taula } from "@/lib/atles-export";
import { potVeure } from "@/lib/atles-privacitat";
import type { AtlesExportVista } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

const VISTES: AtlesExportVista[] = ["municipis", "alertes", "candidatures", "organs", "agregats"];

/**
 * GET /api/atles/exportar?vista=municipis|alertes|candidatures|organs|agregats&format=csv|xlsx&ambit=&eleccio=&nivell=
 * Requereix atles.exportar; respecta l'abast i la minimització (sense contactes). Auditat.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles.exportar", "EDIT");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const vista = (sp.get("vista") ?? "municipis") as AtlesExportVista;
  const format = sp.get("format") === "xlsx" ? "xlsx" : "csv";
  const ambit = sp.get("ambit") || "CAT";
  if (!VISTES.includes(vista) || !esAmbitIdValid(ambit)) return errorResponse("Paràmetres no vàlids", "VALIDATION_ERROR", 400);
  if (ambit !== "CAT" && !potVeureAmbit(g.ctx, ambit)) return foraAbast();
  const eleccio = sp.get("eleccio")?.slice(0, 64) || null;
  const { inst, ctx, alertes, radar } = await calcul(eleccio);
  const dins = new Set(ctx.arbre.descendents(ambit));
  const opcions = { perm: g.ctx.perm, abast: g.ctx.abast, alertes, radar, persones: inst.persones, nomComarca: (c: string | null | undefined) => (c ? comarcaPerCodi(c)?.nom ?? null : null) };
  let taula: Taula;
  switch (vista) {
    case "municipis": {
      const ids = [...dins].filter((id) => ["MUNICIPI", "BARRI", "DISTRICTE"].includes(ctx.ambits.get(id)?.tipus ?? "") && potVeureAmbit(g.ctx, id));
      taula = taulaMunicipis(filesTaula(ctx, ids, opcions));
      break;
    }
    case "alertes":
      taula = taulaAlertes(alertes.filter((a) => (a.ambitId ? dins.has(a.ambitId) && potVeureAmbit(g.ctx, a.ambitId) : g.ctx.abast.total && ambit === "CAT")).map((a) => vistaAlerta(a, ctx.ambits)));
      break;
    case "candidatures": {
      if (!potVeure(g.ctx.perm.candidatures)) return errorResponse("Cal el permís atles.candidatures", "FORBIDDEN", 403);
      const e = inst.dades.eleccio;
      const files = e ? await prisma.atlesCandidatura.findMany({ where: { eleccioId: e.id, ambitId: { in: [...dins] } }, include: includeCandidatura }) : [];
      taula = taulaCandidatures(files.filter((c) => potVeureAmbit(g.ctx, c.ambitId)).map((c) => vistaCandidaturaResum(c, ctx, g.ctx.perm, alertes)));
      break;
    }
    case "organs":
      if (!potVeure(g.ctx.perm.organs)) return errorResponse("Cal el permís atles.organs", "FORBIDDEN", 403);
      taula = taulaOrgans(inst.dades.organs.filter((o) => dins.has(o.ambitId) && potVeureAmbit(g.ctx, o.ambitId)).map((o) => vistaOrganResum(ctx, o.id)!).filter(Boolean));
      break;
    case "agregats": {
      const nivell = (sp.get("nivell") ?? "comarca") as "comarca" | "vegueria" | "demarcacio" | "districte";
      if (!["comarca", "vegueria", "demarcacio", "districte"].includes(nivell)) return errorResponse("Nivell no vàlid", "VALIDATION_ERROR", 400);
      taula = taulaAgregats(agregats(ctx, nivell, opcions, { comarca: (c) => comarcaPerCodi(c)?.nom ?? null, vegueria: (c) => vegueriaPerCodi(c)?.nom ?? null }));
      break;
    }
  }
  await auditAtles(g.ctx, "ATLES_EXPORT", "AtlesExportacio", null, { vista, format, ambit, files: taula.files.length, ambNomsPersones: vista === "candidatures" || vista === "municipis" });
  const nom = `atles-${vista}-${ambit.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.${format}`;
  if (format === "csv") return new Response(aCsv(taula), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(await aXlsx(taula, AVIS_RGPD)), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${nom}"`, "Cache-Control": "no-store" } });
}
