import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { veuPotencial } from "@/lib/jovent-potencial";
import { MilitantsList } from "@/components/jovent/MilitantsList";

export const dynamic = "force-dynamic";

export default async function MilitantsPage() {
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

  const [militants, total] = await Promise.all([
    prisma.militantJove.findMany({
      where: scope,
      orderBy: { dataAlta: "desc" },
      take: 50,
      select: {
        id: true,
        nom: true,
        municipi: true,
        comarca: true,
        territori: true,
        dataNaix: true,
        dataAlta: true,
        estat: true,
        activitat: true,
        // Potencial polític: només admins
        potencial: veuPotencial(session.user.role),
        etiquetes: true,
        _count: { select: { notes: true } },
      },
    }),
    prisma.militantJove.count({ where: scope }),
  ]);

  const initialMilitants = militants.map((m) => ({
    ...m,
    edat: new Date().getFullYear() - new Date(m.dataNaix).getFullYear(),
    dataNaix: m.dataNaix.toISOString(),
    dataAlta: m.dataAlta.toISOString(),
  }));

  return <MilitantsList initialMilitants={initialMilitants} initialTotal={total} ambPotencial={veuPotencial(session.user.role)} />;
}
