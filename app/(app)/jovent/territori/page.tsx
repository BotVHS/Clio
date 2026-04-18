import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { TerritoriAnalisi } from "@/components/jovent/TerritoriAnalisi";
import { getComarcasByTerritoriId, TERRITORIS, MUNICIPIS_BY_COMARCA } from "@/lib/jovent-data";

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

  const [byComarca, byMunicipi, byTerr] = await Promise.all([
    prisma.militantJove.groupBy({ by: ["comarca"],   where: { ...scope, estat: { not: "BAIXA" } }, _count: true }),
    prisma.militantJove.groupBy({ by: ["municipi"],  where: { ...scope, estat: { not: "BAIXA" } }, _count: true }),
    prisma.militantJove.groupBy({ by: ["territori"], where: { ...scope, estat: { not: "BAIXA" } }, _count: true }),
  ]);

  const comarcaCounts: Record<string, number> = Object.fromEntries(byComarca.map((r) => [r.comarca, r._count]));
  const munCounts:     Record<string, number> = Object.fromEntries(byMunicipi.map((r) => [r.municipi, r._count]));
  const byTerritori:   Record<string, number> = Object.fromEntries(byTerr.map((r) => [r.territori, r._count]));

  // Determine which municipalities to show based on scope
  let allMunicipis: string[] = [];
  const territorisToShow = scope.territori
    ? TERRITORIS.filter((t) => t.id === scope.territori)
    : TERRITORIS;

  for (const t of territorisToShow) {
    const comarques = getComarcasByTerritoriId(t.id);
    for (const comarca of comarques) {
      const muns = MUNICIPIS_BY_COMARCA[comarca] ?? [];
      allMunicipis = allMunicipis.concat(muns);
    }
  }
  allMunicipis = Array.from(new Set(allMunicipis));

  const ambMilitants   = allMunicipis.filter((m) => (munCounts[m] ?? 0) > 0);
  const senseMilitants = allMunicipis.filter((m) => !munCounts[m]);

  // Build comarquesDetail
  const comarquesDetail: Array<{
    comarca: string;
    territori: string;
    territoriId: string;
    total: number;
    municipis: Array<{ nom: string; count: number }>;
  }> = [];

  for (const t of territorisToShow) {
    const comarques = getComarcasByTerritoriId(t.id);
    for (const comarca of comarques) {
      const muns = MUNICIPIS_BY_COMARCA[comarca] ?? [];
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
