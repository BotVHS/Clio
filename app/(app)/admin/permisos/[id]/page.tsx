import { esAdminOMaster, ROLS_ADMIN } from "@/lib/roles";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, UserCircle } from "lucide-react";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PermissionMatrix } from "@/components/admin/PermissionMatrix";

/**
 * Pàgina de permisos d'un usuari concret: matriu completa de funcionalitats.
 * Només accessible per a admins (la gestió de permisos no és delegable).
 */
export default async function PermisosUsuariPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (session.user.role !== "ADMIN") redirect("/");

  const { id } = await params;

  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true, active: true },
  });
  if (!user) notFound();

  // Els admins no es poden restringir: torna a la llista
  if (esAdminOMaster(user.role)) redirect("/admin/permisos");

  const otherUsers = await prisma.user.findMany({
    where: { id: { not: user.id }, role: { notIn: [...ROLS_ADMIN] }, municipiOnly: false },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true, role: true, active: true },
  });

  return (
    <div className="max-w-3xl space-y-20">
      <div>
        <Link
          href="/admin/permisos"
          className="inline-flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-primary transition-colors mb-10"
        >
          <ArrowLeft size={13} /> Tots els usuaris
        </Link>

        <div className="flex items-center gap-14">
          <div className="w-[44px] h-[44px] rounded-full bg-surface border border-border flex items-center justify-center shrink-0">
            <UserCircle size={24} className={user.active ? "text-text-tertiary" : "text-red-400"} />
          </div>
          <div className="min-w-0">
            <h1 className="text-page-title truncate">
              {user.name}
              {!user.active && <span className="ml-10 text-[13px] text-red-500 font-normal">Bloquejat</span>}
            </h1>
            <p className="text-[13px] text-text-tertiary truncate">{user.email}</p>
          </div>
        </div>
      </div>

      <PermissionMatrix user={user} otherUsers={otherUsers} />
    </div>
  );
}
