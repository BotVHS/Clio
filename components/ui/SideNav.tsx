"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Home, Calendar, Search, LogOut, ShieldCheck, Sparkles, ScrollText } from "lucide-react";

const LOGS_OWNER_EMAIL = "xlbert@proton.me";

const navItems = [
  { href: "/", icon: Home, label: "Inici" },
  { href: "/agenda", icon: Calendar, label: "Agenda" },
  { href: "/cerca", icon: Search, label: "Cerca" },
  { href: "/cerca-ia", icon: Sparkles, label: "Cerca IA" },
];

interface SideNavProps {
  userName?: string | null;
  userRole?: string | null;
  userEmail?: string | null;
}

export function SideNav({ userName, userRole, userEmail }: SideNavProps) {
  const pathname = usePathname();

  return (
    <aside className="hidden lg:flex fixed left-0 top-0 h-screen w-[220px] flex-col bg-brand z-50">
      {/* Logo + usuari */}
      <div className="px-20 pt-28 pb-20 border-b border-white/10">
        <p className="text-[10px] font-bold tracking-[2px] uppercase text-white/50 mb-6">Aliança Catalana</p>
        <p className="text-[22px] font-bold tracking-tight text-white leading-none">Clio</p>
        {userName && (
          <p className="text-[12px] text-white/50 mt-8 truncate">{userName}</p>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-12 py-16 space-y-2">
        {navItems.map(({ href, icon: Icon, label }) => {
          const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`relative flex items-center gap-10 px-12 py-9 rounded-card text-[14px] font-medium transition-all ${
                isActive
                  ? "bg-white/15 text-white before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-[20px] before:w-[3px] before:rounded-r-full before:bg-white"
                  : "text-white/60 hover:text-white hover:bg-white/10"
              }`}
            >
              <Icon size={17} strokeWidth={isActive ? 2 : 1.5} />
              {label}
            </Link>
          );
        })}

        {userRole === "ADMIN" && (
          <Link
            href="/admin"
            className={`relative flex items-center gap-10 px-12 py-9 rounded-card text-[14px] font-medium transition-all ${
              pathname.startsWith("/admin")
                ? "bg-white/15 text-white before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-[20px] before:w-[3px] before:rounded-r-full before:bg-white"
                : "text-white/60 hover:text-white hover:bg-white/10"
            }`}
          >
            <ShieldCheck size={17} strokeWidth={pathname.startsWith("/admin") ? 2 : 1.5} />
            Admin
          </Link>
        )}

        {userEmail === LOGS_OWNER_EMAIL && (
          <Link
            href="/logs"
            className={`relative flex items-center gap-10 px-12 py-9 rounded-card text-[14px] font-medium transition-all ${
              pathname.startsWith("/logs")
                ? "bg-white/15 text-white before:absolute before:left-0 before:top-1/2 before:-translate-y-1/2 before:h-[20px] before:w-[3px] before:rounded-r-full before:bg-white"
                : "text-white/60 hover:text-white hover:bg-white/10"
            }`}
          >
            <ScrollText size={17} strokeWidth={pathname.startsWith("/logs") ? 2 : 1.5} />
            Auditoria
          </Link>
        )}
      </nav>

      {/* Logout */}
      <div className="px-12 pb-24 border-t border-white/10 pt-12">
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center gap-10 px-12 py-9 w-full rounded-card text-[14px] font-medium text-white/50 hover:text-white hover:bg-white/10 transition-all"
        >
          <LogOut size={17} strokeWidth={1.5} />
          Tancar sessió
        </button>
      </div>
    </aside>
  );
}
