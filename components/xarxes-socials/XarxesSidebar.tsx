"use client";

import { Share2, Newspaper, ChevronRight, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

interface XarxesSidebarProps {
  visibleModules?: string[];
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

interface NavItemDef {
  id: string;
  href: string;
  label: string;
  icon: React.ElementType;
  module: string | null;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: "comptes", href: "/xarxes-socials",        label: "Comptes",  icon: Share2,     module: null     },
  { id: "premsa",  href: "/xarxes-socials/premsa",  label: "Premsa",   icon: Newspaper,  module: "premsa" },
];

function NavItem({
  item,
  active,
  onClick,
}: {
  item: NavItemDef;
  active: boolean;
  onClick: () => void;
}) {
  const Icon = item.icon;
  return (
    <button
      onClick={onClick}
      className={`
        w-full flex items-center gap-8 px-10 py-[9px] rounded-small text-[13px] lg:text-[12px]
        font-medium transition-all group
        ${active
          ? "bg-brand/10 text-brand"
          : "text-text-tertiary hover:text-text-secondary hover:bg-surface"
        }
      `}
    >
      <Icon size={14} className={`shrink-0 ${active ? "text-brand" : ""}`} />
      <span className="flex-1 text-left">{item.label}</span>
      {active && <ChevronRight size={12} className="text-brand/50 shrink-0" />}
    </button>
  );
}

export function XarxesSidebar({
  visibleModules,
  mobileOpen = false,
  onMobileClose,
}: XarxesSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const visibleItems = NAV_ITEMS.filter(
    ({ module }) => module === null || !visibleModules || visibleModules.includes(module)
  );

  const isActive = (item: NavItemDef) => {
    if (item.id === "comptes") {
      // Actiu si estem a /xarxes-socials però NO a /xarxes-socials/premsa
      return pathname === "/xarxes-socials" || (pathname.startsWith("/xarxes-socials/") && !pathname.startsWith("/xarxes-socials/premsa"));
    }
    return pathname.startsWith(item.href);
  };

  return (
    <aside
      className={`
        fixed lg:relative top-[56px] lg:top-0 bottom-0 left-0 z-[36]
        flex flex-col w-[220px] lg:w-[190px] shrink-0 border-r border-border bg-surface
        transition-transform duration-200 lg:translate-x-0
        ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
      `}
    >
      {/* Mobile close */}
      {onMobileClose && (
        <button
          onClick={onMobileClose}
          className="lg:hidden absolute top-12 right-12 p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"
        >
          <X size={16} />
        </button>
      )}

      <nav className="flex-1 px-8 py-12 space-y-[2px] mt-8 lg:mt-0 overflow-y-auto">
        <div className="space-y-[2px]">
          {visibleItems.map((item) => (
            <NavItem
              key={item.id}
              item={item}
              active={isActive(item)}
              onClick={() => {
                router.push(item.href);
                onMobileClose?.();
              }}
            />
          ))}
        </div>
      </nav>
    </aside>
  );
}
