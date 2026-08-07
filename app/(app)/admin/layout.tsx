import { requireModuleAccess } from "@/lib/check-module-access";

/**
 * Accés a la secció Admin: rol ADMIN o delegació explícita (permís "admin").
 * Les subpàgines més sensibles (p. ex. /admin/permisos) afegeixen els seus propis guards.
 * La navegació per pestanyes (usuaris/grups/alertes/premsa/comarques/sistema/mcp/whatsapp)
 * viu al layout del route group (tabs) — permisos/import/parlament en queden fora
 * perquè tenen la seva pròpia capçalera de pàgina completa.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireModuleAccess("admin");
  return <>{children}</>;
}
