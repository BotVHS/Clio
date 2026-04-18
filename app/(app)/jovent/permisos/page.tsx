import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Permisos } from "@/components/jovent/Permisos";

export const dynamic = "force-dynamic";

export default async function PermisosPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const myResponsable = await prisma.joventResponsable.findUnique({ where: { userId: session.user.id } });
  const isAdmin = session.user.role === "ADMIN";
  const isAssessorGeneral = myResponsable?.rol === "ASSESSOR_GENERAL";

  // Allow ADMIN and ASSESSOR_GENERAL to manage permissions
  if (!isAdmin && !isAssessorGeneral) redirect("/jovent");

  const responsables = await prisma.joventResponsable.findMany({
    include: {
      user: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const data = responsables.map((r) => ({
    id: r.id,
    userId: r.userId,
    rol: r.rol,
    territori: r.territori,
    actiu: r.actiu,
    user: { name: r.user.name ?? "", email: r.user.email ?? "" },
  }));

  return <Permisos responsables={data} isAdmin={isAdmin} />;
}
