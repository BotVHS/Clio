import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { calcul, foraAbast, guarda, noTrobat, potVeureAmbit } from "@/lib/atles-api";
import { estatRef } from "@/lib/atles-agregats";
import type { AtlesHistorialResposta } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

/** GET /api/atles/ambits/[id]/historial — línia de temps de l'estat d'implantació. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const id = decodeURIComponent(params.id);
  const { ctx } = await calcul();
  if (!ctx.ambits.has(id)) return noTrobat("Àmbit");
  if (!potVeureAmbit(g.ctx, id)) return foraAbast();
  const files = await prisma.atlesImplantacioHistorial.findMany({ where: { ambitId: id }, orderBy: { data: "desc" }, take: 500 });
  const autors = Array.from(new Set(files.map((f) => f.autorId).filter((x): x is string => !!x)));
  const usuaris = autors.length ? await prisma.user.findMany({ where: { id: { in: autors } }, select: { id: true, name: true } }) : [];
  const nomUsuari = new Map(usuaris.map((u) => [u.id, u.name]));
  const ref = (clau: string) => estatRef(ctx.ix.estatPerClau.get(clau)) ?? { clau, nom: clau };
  const resposta: AtlesHistorialResposta = {
    ambitId: id,
    entrades: files.map((f) => ({
      id: f.id,
      estatAbans: f.estatAbans ? ref(f.estatAbans) : null,
      estatNou: ref(f.estatNou),
      manual: f.manual,
      motiu: f.motiu,
      autor: f.autorId ? nomUsuari.get(f.autorId) ?? null : null,
      data: f.data.toISOString(),
    })),
  };
  return NextResponse.json(resposta);
}
