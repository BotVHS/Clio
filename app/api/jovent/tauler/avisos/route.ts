import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireJoventTaulerApi } from "@/lib/jovent-tauler-access";
import type { AvisDTO } from "@/lib/parlament-espai-tauler";

const DIES_AVISOS = 30;

/**
 * GET /api/jovent/tauler/avisos — targetes del tauler que algú
 * altre t'ha assignat els darrers 30 dies. Tot queda dins del tauler (no passa
 * per les notificacions de Clio). `nou` = posterior a l'última vegada que es van obrir els avisos.
 */
export async function GET() {
  const perm = await requireJoventTaulerApi("veure");
  if (!perm.ok) return perm.response;
  const me = perm.session.user.id;

  const [rows, membre] = await Promise.all([
    prisma.joventTascaActivitat.findMany({
      where: {
        usuariId: me,
        tipus: "ASSIGNAT",
        NOT: { actorId: me },
        createdAt: { gte: new Date(Date.now() - DIES_AVISOS * 86_400_000) },
        // Només si encara hi és assignada i la targeta és viva
        tasca: { arxivadaAt: null, assignats: { some: { userId: me } } },
      },
      select: {
        id: true, createdAt: true,
        actor: { select: { id: true, name: true } },
        tasca: { select: { id: true, numero: true, titol: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.joventTaulerLectura.findUnique({ where: { userId: me }, select: { avisosVistsAt: true } }),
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

/** POST — marca els avisos com a vistos. */
export async function POST() {
  const perm = await requireJoventTaulerApi("veure");
  if (!perm.ok) return perm.response;
  const ara = new Date();
  await prisma.joventTaulerLectura.upsert({
    where: { userId: perm.session.user.id },
    create: { userId: perm.session.user.id, avisosVistsAt: ara },
    update: { avisosVistsAt: ara },
  });
  return NextResponse.json({ ok: true });
}
