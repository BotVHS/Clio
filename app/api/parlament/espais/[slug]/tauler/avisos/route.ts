import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import type { AvisDTO } from "@/lib/parlament-espai-tauler";

const DIES_AVISOS = 30;

/**
 * GET /api/parlament/espais/[slug]/tauler/avisos — targetes d'aquest espai que algú
 * altre t'ha assignat els darrers 30 dies. Tot queda dins de l'espai: no passa
 * per les notificacions de Clio (els comptes exclusius de municipi no hi tenen
 * accés). `nou` = posterior a l'última vegada que es van obrir els avisos.
 */
export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireParlamentApi(params.slug, "tauler", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const me = perm.session.user.id;

  const [rows, membre] = await Promise.all([
    prisma.parlamentTascaActivitat.findMany({
      where: {
        espaiId,
        usuariId: me,
        tipus: "ASSIGNAT",
        NOT: { actorId: me },
        createdAt: { gte: new Date(Date.now() - DIES_AVISOS * 86_400_000) },
        // Només si encara hi és assignada i la targeta és viva
        tasca: { espaiId, arxivadaAt: null, assignats: { some: { userId: me } } },
      },
      select: {
        id: true, createdAt: true,
        actor: { select: { id: true, name: true } },
        tasca: { select: { id: true, numero: true, titol: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    perm.access.membre ? prisma.parlamentMembre.findUnique({ where: { id: perm.access.membre.id }, select: { avisosVistsAt: true } }) : null,
  ]);

  // Una entrada per targeta (la més recent)
  const vistes = new Set<string>();
  const vist = membre?.avisosVistsAt?.getTime() ?? 0;
  const avisos: AvisDTO[] = [];
  for (const r of rows) {
    if (vistes.has(r.tasca.id)) continue;
    vistes.add(r.tasca.id);
    avisos.push({ id: r.id, createdAt: r.createdAt.toISOString(), actor: r.actor, tasca: r.tasca, nou: r.createdAt.getTime() > vist });
  }
  return NextResponse.json({ avisos: avisos.slice(0, 20), noLlegits: avisos.filter((a) => a.nou).length });
}

/** POST — marca els avisos com a vistos (només els membres en porten el compte). */
export async function POST(_req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireParlamentApi(params.slug, "tauler", "VIEW");
  if (!perm.ok) return perm.response;
  if (perm.access.membre) {
    await prisma.parlamentMembre.updateMany({
      where: { id: perm.access.membre.id, espaiId: perm.access.espai.id },
      data: { avisosVistsAt: new Date() },
    });
  }
  return NextResponse.json({ ok: true });
}
