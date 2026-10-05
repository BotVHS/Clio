"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, ShieldCheck, ScrollText, Share2, HardDrive, FileText, Users, Landmark, Building2, Vote } from "lucide-react";

const LOGS_OWNER_EMAIL = "xlbert@proton.me";

const navItems = [
  { href: "/",               icon: Home,      label: "Inici",  module: null             },
  { href: "/intervencions",  icon: FileText,  label: "Interv.", module: "intervencions" },
  { href: "/municipi",       icon: Landmark,  label: "Municipi", module: "municipi"     },
  { href: "/parlament",      icon: Vote,      label: "Parlam.", module: "parlament"    },
  { href: "/institucions",   icon: Building2, label: "Instit.", module: "institucions"  },
  { href: "/arxius",         icon: HardDrive, label: "Arxius", module: "drive"          },
  { href: "/xarxes-socials", icon: Share2,    label: "RRSS",   module: "xarxes-socials" },
];

interface BottomNavProps {
  userRole?: string | null;
  userEmail?: string | null;
  visibleModules?: string[];
  hasJovent?: boolean;
}

export function BottomNav({ userRole, userEmail, visibleModules, hasJovent }: BottomNavProps) {
  const pathname = usePathname();
  const isAdmin = userRole === "ADMIN";

  const filtered = navItems.filter(
    ({ module }) => module === null || !visibleModules || visibleModules.includes(module)
  );

  const items = [
    ...filtered,
    ...((hasJovent || isAdmin) ? [{ href: "/jovent", icon: Users, label: "Jovent", module: null }] : []),
    ...(isAdmin || visibleModules?.includes("admin")
      ? [{ href: "/admin", icon: ShieldCheck, label: "Admin", module: null }]
      : []),
    ...(userEmail === LOGS_OWNER_EMAIL ? [{ href: "/logs", icon: ScrollText, label: "Audit", module: null }] : []),
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-brand border-t border-brand-hover lg:hidden">
      <div className="flex items-center justify-around h-[56px] max-w-lg mx-auto">
        {items.map(({ href, icon: Icon, label }) => {
          const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center gap-[2px] px-12 py-4 transition-colors duration-100 ${
                isActive ? "text-white" : "text-white/50"
              }`}
            >
              <Icon size={20} strokeWidth={isActive ? 2 : 1.5} />
              <span className="text-[10px] font-medium">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
