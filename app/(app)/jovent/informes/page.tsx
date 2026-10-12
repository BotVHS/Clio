import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { veuPotencial } from "@/lib/jovent-potencial";
import { Informes } from "@/components/jovent/Informes";
import { MONTHS_CA, TERRITORIS, getTerritoriFull } from "@/lib/jovent-data";

export const dynamic = "force-dynamic";

export default async function InformesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const responsable = await prisma.joventResponsable.findUnique({
    where: { userId: session.user.id },
  });

  if (!responsable && session.user.role !== "ADMIN") redirect("/");

  const isAssessor =
    session.user.role === "ADMIN" || responsable?.rol === "ASSESSOR_GENERAL";

  const scope =
    responsable?.rol === "CAP_TERRITORIAL" && responsable.territori
      ? { territori: responsable.territori }
      : {};

  // Monthly evolution (last 12 months)
  const now = new Date();
  const total = await prisma.militantJove.count({ where: scope });

  // Fetch all 12 months in parallel, oldest first (i=11) to newest (i=0)
  const monthsRaw = await Promise.all(
    Array.from({ length: 12 }, (_, idx) => {
      const i = 11 - idx; // i=11 is 11 months ago, i=0 is current month
      const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthEnd   = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59);
      const monthIdx   = (now.getMonth() - i + 12) % 12;
      return Promise.all([
        prisma.militantJove.count({ where: { ...scope, dataAlta: { gte: monthStart, lte: monthEnd } } }),
        prisma.militantJove.count({ where: { ...scope, estat: "BAIXA", updatedAt: { gte: monthStart, lte: monthEnd } } }),
      ]).then(([altes, baixes]) => ({ mes: MONTHS_CA[monthIdx], altes, baixes }));
    })
  );

  // Reconstruct historical totals: work backwards from current total
  // total_at_start = total_now - sum(all net changes over 12 months)
  const totalNet = monthsRaw.reduce((s, m) => s + m.altes - m.baixes, 0);
  let running = Math.max(0, total - totalNet);
  const evolution: Array<{ mes: string; altes: number; baixes: number; total: number }> = [];
  for (const m of monthsRaw) {
    evolution.push({ ...m, total: running });
    running = Math.max(0, running + m.altes - m.baixes);
  }

  // Per territori breakdown (assessors only)
  const perTerritori: Array<{ id: string; nom: string; total: number; actius: number }> = [];
  if (isAssessor) {
    for (const t of TERRITORIS) {
      const [tot, actius] = await Promise.all([
        prisma.militantJove.count({ where: { territori: t.id } }),
        prisma.militantJove.count({ where: { territori: t.id, estat: "ACTIU" } }),
      ]);
      perTerritori.push({ id: t.id, nom: t.nom, total: tot, actius });
    }
  }

  // byActivitat
  const byActivitatRaw = await prisma.militantJove.groupBy({
    by: ["activitat"],
    where: scope,
    _count: true,
  });
  const byActivitat = Object.fromEntries(byActivitatRaw.map((r) => [r.activitat, r._count]));

  // byEstat
  const byEstatRaw = await prisma.militantJove.groupBy({
    by: ["estat"],
    where: scope,
    _count: { id: true },
  });
  const byEstat = Object.fromEntries(byEstatRaw.map((r) => [r.estat, r._count.id]));

  // byComarca (top 10)
  const byComarcaRaw = await prisma.militantJove.groupBy({
    by: ["comarca"],
    where: scope,
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: 10,
  });
  const byComarca = byComarcaRaw.map((r) => ({ comarca: r.comarca, _count: { id: r._count.id } }));

  // byEdat — age distribution + extra KPIs
  const today = new Date();
  const cutoffs = {
    menys18: new Date(today.getFullYear() - 18, today.getMonth(), today.getDate()),
    de18a22: new Date(today.getFullYear() - 23, today.getMonth(), today.getDate()),
    de23a27: new Date(today.getFullYear() - 28, today.getMonth(), today.getDate()),
    de28a36: new Date(today.getFullYear() - 37, today.getMonth(), today.getDate()),
  };
  const dateLimitEdat = new Date(today.getFullYear() - 36, today.getMonth(), today.getDate());

  const [cnt_menys18, cnt_18_22, cnt_23_27, cnt_28_36, cnt_mes36,
         byPotencialRaw, actius, moltActius, superenEdat, byMunicipiRaw] = await Promise.all([
    prisma.militantJove.count({ where: { ...scope, dataNaix: { gt: cutoffs.menys18 } } }),
    prisma.militantJove.count({ where: { ...scope, dataNaix: { gte: cutoffs.de18a22, lte: cutoffs.menys18 } } }),
    prisma.militantJove.count({ where: { ...scope, dataNaix: { gte: cutoffs.de23a27, lte: cutoffs.de18a22 } } }),
    prisma.militantJove.count({ where: { ...scope, dataNaix: { gte: cutoffs.de28a36, lte: cutoffs.de23a27 } } }),
    prisma.militantJove.count({ where: { ...scope, dataNaix: { lte: cutoffs.de28a36 } } }),
    prisma.militantJove.groupBy({ by: ["potencial"], where: scope, _count: { id: true } }),
    prisma.militantJove.count({ where: { ...scope, estat: "ACTIU" } }),
    prisma.militantJove.count({ where: { ...scope, activitat: "MOLT_ACTIU", estat: "ACTIU" } }),
    prisma.militantJove.count({ where: { ...scope, estat: "ACTIU", dataNaix: { lt: dateLimitEdat } } }),
    prisma.militantJove.groupBy({
      by: ["municipi"],
      where: scope,
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: 5,
    }),
  ]);
  const byEdat = {
    menys18:  cnt_menys18,
    de18a22:  cnt_18_22,
    de23a27:  cnt_23_27,
    de28a36:  cnt_28_36,
    mes36:    cnt_mes36,
  };
  const byPotencial = Object.fromEntries(byPotencialRaw.map((r) => [r.potencial, r._count.id]));
  const byMunicipiTop = byMunicipiRaw.map((r) => ({ municipi: r.municipi, _count: { id: r._count.id } }));

  const territoriFull = responsable?.territori ? getTerritoriFull(responsable.territori) : null;

  // Objectiu del territori de l'usuari (o global si assessor)
  const objectiuRaw = await prisma.joventObjectiu.findUnique({
    where: { territori: responsable?.territori ?? undefined },
  }).catch(() => null);
  const objectiu = objectiuRaw ? {
    territori:      objectiuRaw.territori ?? null,
    totalActius:    objectiuRaw.totalActius,
    moltActius:     objectiuRaw.moltActius,
    altesPerMes:    objectiuRaw.altesPerMes,
    maxSuperenEdat: objectiuRaw.maxSuperenEdat,
  } : null;

  return (
    <Informes
      data={{ perTerritori, evolution, byActivitat, total, byEstat, byComarca, byEdat, byPotencial: veuPotencial(session.user.role) ? byPotencial : undefined, actius, moltActius, superenEdat, byMunicipiTop }}
      userName={session.user.name ?? ""}
      userTerritoriNom={territoriFull?.nom ?? "Tota Catalunya"}
      isAssessor={isAssessor}
      userTerritoriId={responsable?.territori ?? null}
      objectiu={objectiu}
    />
  );
}
