"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usaMenuMobilReduit } from "@/lib/navegacio-mobil";
import { BottomNavReduida } from "./BottomNavReduida";
import { Home, ShieldCheck, ScrollText, Share2, HardDrive, FileText, Users, Landmark, Building2, Vote, Clapperboard } from "lucide-react";

const LOGS_OWNER_EMAIL = "xlbert@proton.me";

const navItems = [
  { href: "/",               icon: Home,      label: "Inici",  module: null             },
  { href: "/intervencions",  icon: FileText,  label: "Interv.", module: "intervencions" },
  { href: "/municipi",       icon: Landmark,  label: "Municipi", module: "municipi"     },
  { href: "/parlament",      icon: Vote,      label: "Parlam.", module: "parlament"    },
  { href: "/institucions",   icon: Building2, label: "Instit.", module: "institucions"  },
  { href: "/arxius",         icon: HardDrive, label: "Arxius", module: "drive"          },
  { href: "/xarxes-socials", icon: Share2,    label: "RRSS",   module: "xarxes-socials" },
  { href: "/altaveu",        icon: Clapperboard, label: "Altaveu", module: "altaveu"      },
];

interface BottomNavProps {
  userRole?: string | null;
  userEmail?: string | null;
  visibleModules?: string[];
  hasJovent?: boolean;
  /** Usuari MASTER (no impersonant): «Consola Master» i «Auditoria» al full «Més» */
  isMaster?: boolean;
}

export function BottomNav(props: BottomNavProps) {
  const { userRole, userEmail, visibleModules, isMaster } = props;
  // ADMIN i MASTER veuen tots els mòduls: barra reduïda + full «Més»
  if (usaMenuMobilReduit(userRole)) {
    return (
      <BottomNavReduida
        visibleModules={visibleModules}
        mostraJovent={true}
        mostraAdmin={true}
        mostraMaster={!!isMaster}
        mostraAuditoria={userEmail === LOGS_OWNER_EMAIL || !!isMaster}
      />
    );
  }
  return <BottomNavClassica {...props} />;
}

/** Barra clàssica (usuaris no administradors): sense canvis. */
function BottomNavClassica({ userRole, userEmail, visibleModules, hasJovent }: BottomNavProps) {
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
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-brand border-t border-brand-hover lg:hidden print:!hidden">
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
