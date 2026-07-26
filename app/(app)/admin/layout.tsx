import { requireModuleAccess } from "@/lib/check-module-access";

/**
 * Accés a la secció Admin: rol ADMIN o delegació explícita (permís "admin").
 * Les subpàgines més sensibles (p. ex. /admin/permisos) afegeixen els seus propis guards.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("admin");
  return <>{children}</>;
}
