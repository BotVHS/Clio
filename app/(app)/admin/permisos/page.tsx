import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PermisosUserList } from "@/components/admin/PermisosUserList";
import { rolVisiblePer } from "@/lib/roles";

/**
 * Pàgina de control total de permisos: llista d'usuaris.
 * Només accessible per a admins (la gestió de permisos no és delegable).
 */
export default async function PermisosPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/");

  const users = await prisma.user.findMany({
    where: { municipiOnly: false },
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true, active: true },
  });

  return (
    <div className="max-w-3xl space-y-20">
      <div>
        <h1 className="text-page-title">Control de permisos</h1>
        <p className="text-[13px] text-text-secondary mt-6 max-w-xl">
          Tria un usuari per definir, funcionalitat per funcionalitat, què pot veure i què pot
          editar a Clio — incloses les pestanyes d&apos;administració delegables. Els administradors
          sempre tenen accés total i no es poden restringir.
        </p>
      </div>

      <PermisosUserList
        users={users.map((u) => ({ ...u, role: rolVisiblePer(u.role, !!session.user.master) }))}
        currentUserId={session.user.id}
      />
    </div>
  );
}
