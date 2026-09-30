"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { useMyPermissions } from "@/lib/hooks";
import { ShieldCheck, Users, UsersRound, Bell, Newspaper, MapPin, Layers, Plug, Share2, ExternalLink, ShieldAlert, FileLock2, FolderInput, Landmark } from "lucide-react";

interface Tab {
  id: string;
  label: string;
  href: string;
  icon: typeof Users;
}

/**
 * Navegació per pestanyes de /admin (usuaris/grups/alertes/premsa/comarques/sistema/mcp/whatsapp).
 * L'accés a la secció en general ja el garanteix el layout server-side
 * (requireModuleAccess a app/(app)/admin/layout.tsx) — aquí només calen el
 * gating fi per pestanya (cada una requereix el seu propi permís delegable)
 * i el redirect si la ruta actual no correspon a cap pestanya visible.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const { data: myPerms, isLoading: permsLoading } = useMyPermissions();

  const isAdmin = session?.user.role === "ADMIN";
  const can = (key: string, min: "VIEW" | "EDIT" = "VIEW"): boolean => {
    if (isAdmin) return true;
    const level = myPerms?.effective?.[key] ?? "NONE";
    return min === "VIEW" ? level !== "NONE" : level === "EDIT";
  };

  const tabGroups: { label: string; tabs: Tab[] }[] = [
    {
      label: "Usuaris i accés",
      tabs: [
        ...(can("admin.usuaris") ? [{ id: "usuaris", label: "Usuaris", href: "/admin", icon: Users }] : []),
        ...(can("admin.grups") ? [{ id: "grups", label: "Grups", href: "/admin/grups", icon: UsersRound }] : []),
        ...(can("admin.usuaris") ? [{ id: "drive-orfes", label: "Drive orfe", href: "/admin/drive-orfes", icon: FolderInput }] : []),
        ...(can("admin.alertes") ? [{ id: "alertes", label: "Alertes", href: "/admin/alertes", icon: Bell }] : []),
      ],
    },
    {
      // Espais municipals compartimentats: només admins (no és delegable)
      label: "Municipis",
      tabs: [...(isAdmin ? [{ id: "municipis", label: "Municipis", href: "/admin/municipis", icon: Landmark }] : [])],
    },
    {
      label: "Contingut",
      tabs: [
        ...(can("admin.premsa") ? [{ id: "premsa", label: "Premsa", href: "/admin/premsa", icon: Newspaper }] : []),
        ...(can("admin.comarques") ? [{ id: "comarques", label: "Comarques", href: "/admin/comarques", icon: MapPin }] : []),
      ],
    },
    {
      label: "Sistema",
      tabs: [
        ...(can("admin.sistema") ? [{ id: "sistema", label: "Sistema", href: "/admin/sistema", icon: Layers }] : []),
        ...(can("admin.mcp") ? [{ id: "mcp", label: "MCP", href: "/admin/mcp", icon: Plug }] : []),
        ...(isAdmin ? [{ id: "seguretat", label: "Seguretat", href: "/admin/seguretat/alertes", icon: ShieldAlert }] : []),
        ...(can("admin.xarxes-socials")
          ? [{ id: "xarxes-socials", label: "Xarxes Socials", href: "/admin/xarxes-socials", icon: Share2 }]
          : []),
        ...(can("admin.rgpd") ? [{ id: "rgpd", label: "RGPD", href: "/admin/rgpd", icon: FileLock2 }] : []),
      ],
    },
  ].filter((g) => g.tabs.length > 0);

  const visibleTabs = tabGroups.flatMap((g) => g.tabs);

  // Si la ruta actual no correspon a cap pestanya visible (l'usuari no té permís
  // per a aquesta secció concreta), redirigeix a la primera pestanya disponible.
  useEffect(() => {
    if (permsLoading || visibleTabs.length === 0) return;
    const matches = visibleTabs.some((t) => (t.href === "/admin" ? pathname === "/admin" : pathname.startsWith(t.href)));
    if (!matches) router.replace(visibleTabs[0].href);
  }, [pathname, permsLoading, visibleTabs, router]);

  if (!isAdmin && permsLoading) {
    return (
      <div className="max-w-2xl space-y-24">
        <h1 className="text-page-title">Administració</h1>
        <div className="h-[120px] bg-surface border border-border rounded-card animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-24">
      {/* Header */}
      <div>
        <h1 className="text-page-title">Administració</h1>
      </div>

      {/* Tab nav agrupada */}
      <div className="flex flex-wrap items-end gap-x-20 gap-y-10 border-b border-border pb-0">
        {tabGroups.map((group) => (
          <div key={group.label}>
            <p className="text-[9px] font-bold tracking-[1.5px] uppercase text-text-tertiary/70 mb-2 px-2">
              {group.label}
            </p>
            <div className="flex items-end gap-0">
              {group.tabs.map(({ id, label, href, icon: Icon }) => {
                const active = href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
                return (
                  <Link
                    key={id}
                    href={href}
                    className={`flex items-center gap-6 px-12 py-10 text-[13px] font-medium transition-colors border-b-2 -mb-px ${
                      active
                        ? "border-text-primary text-text-primary"
                        : "border-transparent text-text-tertiary hover:text-text-secondary"
                    }`}
                  >
                    <Icon size={14} />
                    {label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}

        {/* Control de permisos: pàgina pròpia, només per a admins */}
        {isAdmin && (
          <div className="ml-auto">
            <Link
              href="/admin/permisos"
              className="flex items-center gap-6 px-12 py-10 text-[13px] font-medium text-text-tertiary hover:text-text-primary transition-colors border-b-2 border-transparent -mb-px"
            >
              <ShieldCheck size={14} />
              Permisos
              <ExternalLink size={11} className="opacity-60" />
            </Link>
          </div>
        )}
      </div>

      {children}
    </div>
  );
}
