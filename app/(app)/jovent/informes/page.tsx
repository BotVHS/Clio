import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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
  const evolution: Array<{ mes: string; altes: number; baixes: number; total: number }> = [];
  let running = Math.max(0, total);

  for (let i = 11; i >= 0; i--) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthEnd   = new Date(now.getFullYear(), now.getMonth() - i + 1, 0, 23, 59, 59);
    const [altes, baixes] = await Promise.all([
      prisma.militantJove.count({ where: { ...scope, dataAlta:  { gte: monthStart, lte: monthEnd } } }),
      prisma.militantJove.count({ where: { ...scope, estat: "BAIXA", updatedAt: { gte: monthStart, lte: monthEnd } } }),
    ]);
    const monthIdx = (now.getMonth() - i + 12) % 12;
    evolution.push({ mes: MONTHS_CA[monthIdx], altes, baixes, total: running });
    running = running + altes - baixes;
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

  const territoriFull = responsable?.territori ? getTerritoriFull(responsable.territori) : null;

  return (
    <Informes
      data={{ perTerritori, evolution, byActivitat, total }}
      userName={session.user.name ?? ""}
      userTerritoriNom={territoriFull?.nom ?? "Tota Catalunya"}
      isAssessor={isAssessor}
    />
  );
}
