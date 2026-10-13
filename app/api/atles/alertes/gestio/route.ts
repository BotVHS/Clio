import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { aData, auditAtles, calcul, cos, foraAbast, guarda, noTrobat, potEditarAmbit } from "@/lib/atles-api";
import { invalidaAtles } from "@/lib/atles-dades";
import { alertaGestio } from "@/lib/atles-schemas";
import { vistaAlerta } from "@/lib/atles-vistes";

export const dynamic = "force-dynamic";

/** PATCH /api/atles/alertes/gestio — assigna, ajorna (amb motiu), descarta (amb motiu) o reobre una alerta. */
export async function PATCH(req: NextRequest) {
  const g = await guarda(req, "atles", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, alertaGestio);
  if (!b.ok) return b.response;
  const v = b.data;
  const { ctx, alertesTotes } = await calcul();
  const a = alertesTotes.find((x) => x.clau === v.clau);
  if (!a) return noTrobat("Alerta (pot ser que ja no es compleixi)");
  if (a.ambitId ? !potEditarAmbit(g.ctx, a.ambitId) : !g.ctx.abast.total) return foraAbast();
  const ara = new Date();
  const fins = v.accio === "AJORNA" ? (v.fins ? aData(v.fins)! : new Date(ara.getTime() + (v.dies ?? 7) * 86400000)) : null;
  const dades =
    v.accio === "ASSIGNA"
      ? { estat: "ASSIGNADA" as const, assignadaA: v.assignadaA ?? g.ctx.userId, ajornadaFins: null }
      : v.accio === "AJORNA"
        ? { estat: "AJORNADA" as const, ajornadaFins: fins, motiu: v.motiu ?? null }
        : v.accio === "DESCARTA"
          ? { estat: "DESCARTADA" as const, motiu: v.motiu ?? null, ajornadaFins: null }
          : { estat: "OBERTA" as const, ajornadaFins: null, motiu: v.motiu ?? null };
  await prisma.atlesAlertaEstat.upsert({
    where: { clau: v.clau },
    update: { ...dades, autorId: g.ctx.userId },
    create: { clau: v.clau, reglaClau: a.regla, ambitId: a.ambitId, ...dades, autorId: g.ctx.userId },
  });
  await auditAtles(g.ctx, "ATLES_ALERTA_GESTIO", "AtlesAlertaEstat", v.clau, { accio: v.accio, regla: a.regla, ambitId: a.ambitId, assignadaA: v.accio === "ASSIGNA" ? dades.assignadaA ?? null : undefined });
  invalidaAtles();
  const actual = (await calcul()).alertesTotes.find((x) => x.clau === v.clau) ?? a;
  return NextResponse.json(vistaAlerta(actual, ctx.ambits));
}
