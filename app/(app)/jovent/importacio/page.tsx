import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ImportExcel } from "@/components/jovent/ImportExcel";

export const dynamic = "force-dynamic";

export default async function ImportacioPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const responsable = await prisma.joventResponsable.findUnique({
    where: { userId: session.user.id },
  });

  if (!responsable && session.user.role !== "ADMIN") redirect("/");

  const isAssessor =
    session.user.role === "ADMIN" || responsable?.rol === "ASSESSOR_GENERAL";

  const logs = await prisma.joventImportLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      nomFitxer: true,
      midaBytes: true,
      totalRegistres: true,
      nousRegistres: true,
      errors: true,
      duplicats: true,
      autorNom: true,
      createdAt: true,
    },
  });

  const importLogs = logs.map((l) => ({
    ...l,
    createdAt: l.createdAt.toISOString(),
  }));

  const [comarques, municipis] = await Promise.all([
    prisma.comarca.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true, territori: true } }),
    prisma.municipi.findMany({ orderBy: { nom: "asc" }, select: { id: true, nom: true, comarcaId: true } }),
  ]);

  return (
    <ImportExcel
      isAssessor={isAssessor}
      importLogs={importLogs}
      comarques={comarques}
      municipis={municipis}
    />
  );
}
