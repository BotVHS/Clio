import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TerritoriAnalisi } from "@/components/jovent/TerritoriAnalisi";
import { TERRITORIS } from "@/lib/jovent-data";
import { TerritoriJovent } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function TerritoriPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const responsable = await prisma.joventResponsable.findUnique({
    where: { userId: session.user.id },
  });

  if (!responsable && session.user.role !== "ADMIN") redirect("/");

  const scope =
    responsable?.rol === "CAP_TERRITORIAL" && responsable.territori
      ? { territori: responsable.territori }
      : {};

  const [byComarca, byMunicipi, byTerr, municipisDB] = await Promise.all([
    prisma.militantJove.groupBy({ by: ["comarca"],   where: { ...scope, estat: { not: "BAIXA" } }, _count: true }),
    prisma.militantJove.groupBy({ by: ["municipi"],  where: { ...scope, estat: { not: "BAIXA" } }, _count: true }),
    prisma.militantJove.groupBy({ by: ["territori"], where: { ...scope, estat: { not: "BAIXA" } }, _count: true }),
    // Fetch canonical municipality list from DB (seeded, ~960 municipis)
    prisma.municipi.findMany({
      where: scope.territori
        ? { comarca: { territori: scope.territori as TerritoriJovent } }
        : {},
      select: { nom: true, comarca: { select: { nom: true, territori: true } } },
      orderBy: { nom: "asc" },
    }),
  ]);

  const comarcaCounts: Record<string, number> = Object.fromEntries(byComarca.map((r) => [r.comarca, r._count]));
  const munCounts:     Record<string, number> = Object.fromEntries(byMunicipi.map((r) => [r.municipi, r._count]));
  const byTerritori:   Record<string, number> = Object.fromEntries(byTerr.map((r) => [r.territori, r._count]));

  // Build municipality lists from DB data
  const allMunicipis = municipisDB.map((m) => m.nom);
  const ambMilitants   = allMunicipis.filter((m) => (munCounts[m] ?? 0) > 0);
  const senseMilitants = allMunicipis.filter((m) => !munCounts[m]);

  // Build comarquesDetail from DB comarques
  const territorisToShow = scope.territori
    ? TERRITORIS.filter((t) => t.id === scope.territori)
    : TERRITORIS;

  // Group DB municipis by comarca (maintaining order from DB)
  const municipisByComarca: Record<string, string[]> = {};
  const comarcaToTerritoriId: Record<string, string> = {};
  for (const m of municipisDB) {
    const c = m.comarca.nom;
    if (!municipisByComarca[c]) {
      municipisByComarca[c] = [];
      comarcaToTerritoriId[c] = m.comarca.territori as string;
    }
    municipisByComarca[c].push(m.nom);
  }

  // Build comarquesDetail ordered by territori order then comarca name
  const visibleTerritoriIds = new Set(territorisToShow.map((t) => t.id));
  const comarquesDetail: Array<{
    comarca: string;
    territori: string;
    territoriId: string;
    total: number;
    municipis: Array<{ nom: string; count: number }>;
  }> = [];

  for (const t of territorisToShow) {
    if (!visibleTerritoriIds.has(t.id)) continue;
    const comarquesInTerritori = Object.entries(comarcaToTerritoriId)
      .filter(([, tid]) => tid === t.id)
      .map(([c]) => c)
      .sort((a, b) => a.localeCompare(b, "ca"));

    for (const comarca of comarquesInTerritori) {
      const muns = (municipisByComarca[comarca] ?? []).sort((a, b) => a.localeCompare(b, "ca"));
      comarquesDetail.push({
        comarca,
        territori: t.nom,
        territoriId: t.id,
        total: comarcaCounts[comarca] ?? 0,
        municipis: muns.map((nom) => ({ nom, count: munCounts[nom] ?? 0 })),
      });
    }
  }

  return (
    <TerritoriAnalisi
      data={{
        munCounts,
        comarcaCounts,
        byTerritori,
        uniqueMunicipis: allMunicipis,
        ambMilitants,
        senseMilitants,
        comarquesDetail,
      }}
    />
  );
}
