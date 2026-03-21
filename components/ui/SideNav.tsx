"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Home, Calendar, Search, LogOut, ShieldCheck, Sparkles } from "lucide-react";

const navItems = [
  { href: "/", icon: Home, label: "Inici" },
  { href: "/agenda", icon: Calendar, label: "Agenda" },
  { href: "/cerca", icon: Search, label: "Cerca" },
  { href: "/cerca-ia", icon: Sparkles, label: "Cerca IA" },
];

interface SideNavProps {
  userName?: string | null;
  userRole?: string | null;
}

export function SideNav({ userName, userRole }: SideNavProps) {
  const pathname = usePathname();

  return (
    <aside className="hidden lg:flex fixed left-0 top-0 h-screen w-[200px] flex-col border-r border-border bg-surface z-50">
      <div className="px-20 pt-24 pb-16 border-b border-border">
        <p className="text-[11px] font-bold tracking-[1.5px] uppercase text-brand mb-4">Aliança Catalana</p>
        <p className="text-[16px] font-bold tracking-tight text-text-primary">Clio</p>
        {userName && (
          <p className="text-[12px] text-text-tertiary mt-2 truncate">{userName}</p>
        )}
      </div>

      <nav className="flex-1 px-12 space-y-2">
        {navItems.map(({ href, icon: Icon, label }) => {
          const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-10 px-12 py-8 rounded-card text-[14px] font-medium transition-colors ${
                isActive
                  ? "bg-brand-light text-brand"
                  : "text-text-secondary hover:text-text-primary hover:bg-background"
              }`}
            >
              <Icon size={18} strokeWidth={isActive ? 2 : 1.5} />
              {label}
            </Link>
          );
        })}

        {userRole === "ADMIN" && (
          <Link
            href="/admin"
            className={`flex items-center gap-10 px-12 py-8 rounded-card text-[14px] font-medium transition-colors ${
              pathname.startsWith("/admin")
                ? "bg-brand-light text-brand"
                : "text-text-secondary hover:text-text-primary hover:bg-background"
            }`}
          >
            <ShieldCheck size={18} strokeWidth={pathname.startsWith("/admin") ? 2 : 1.5} />
            Admin
          </Link>
        )}
      </nav>

      <div className="px-12 pb-20">
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="flex items-center gap-10 px-12 py-8 w-full rounded-card text-[14px] font-medium text-text-secondary hover:text-text-primary hover:bg-background transition-colors"
        >
          <LogOut size={18} strokeWidth={1.5} />
          Tancar sessió
        </button>
      </div>
    </aside>
  );
}
