"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Calendar, Search, ShieldCheck, Sparkles, ScrollText } from "lucide-react";

const LOGS_OWNER_EMAIL = "xlbert@proton.me";

const navItems = [
  { href: "/", icon: Home, label: "Inici" },
  { href: "/agenda", icon: Calendar, label: "Agenda" },
  { href: "/cerca", icon: Search, label: "Cerca" },
  { href: "/cerca-ia", icon: Sparkles, label: "IA" },
];

interface BottomNavProps {
  userRole?: string | null;
  userEmail?: string | null;
}

export function BottomNav({ userRole, userEmail }: BottomNavProps) {
  const pathname = usePathname();
  const isAdmin = userRole === "ADMIN";

  const items = [
    ...navItems,
    ...(isAdmin ? [{ href: "/admin", icon: ShieldCheck, label: "Admin" }] : []),
    ...(userEmail === LOGS_OWNER_EMAIL ? [{ href: "/logs", icon: ScrollText, label: "Audit" }] : []),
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
