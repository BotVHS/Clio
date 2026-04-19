import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ComarcesManager } from "@/components/jovent/ComarcesManager";

export const dynamic = "force-dynamic";

export default async function ComarcesPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const responsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
  if (!responsable && session.user.role !== "ADMIN") redirect("/");

  const isAdmin = session.user.role === "ADMIN";

  const comarques = await prisma.comarca.findMany({
    orderBy: [{ territori: "asc" }, { nom: "asc" }],
    include: {
      sinonims: true,
      _count: { select: { municipis: true } },
    },
  });

  const sinonimsMunicipi = await prisma.municipiSinonim.findMany({
    orderBy: { nom: "asc" },
    include: { municipi: { include: { comarca: { select: { nom: true, territori: true } } } } },
  });

  return (
    <ComarcesManager
      isAdmin={isAdmin}
      comarques={comarques.map((c) => ({
        id: c.id,
        nom: c.nom,
        territori: c.territori,
        totalMunicipis: c._count.municipis,
        sinonims: c.sinonims.map((s) => ({ id: s.id, nom: s.nom })),
      }))}
      sinonimsMunicipi={sinonimsMunicipi.map((s) => ({
        id: s.id,
        nom: s.nom,
        municipiNom: s.municipi.nom,
        comarcaNom: s.municipi.comarca.nom,
        territori: s.municipi.comarca.territori,
      }))}
    />
  );
}
