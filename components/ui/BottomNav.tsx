"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Calendar, Search, PenSquare } from "lucide-react";

const navItems = [
  { href: "/", icon: Home, label: "Inici" },
  { href: "/agenda", icon: Calendar, label: "Agenda" },
  { href: "/cerca", icon: Search, label: "Cerca" },
  { href: "/nova", icon: PenSquare, label: "Nova" },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-surface border-t border-border lg:hidden">
      <div className="flex items-center justify-around h-[56px] max-w-lg mx-auto">
        {navItems.map(({ href, icon: Icon, label }) => {
          const isActive = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center gap-[2px] px-12 py-4 transition-colors duration-100 ${
                isActive ? "text-text-primary" : "text-text-tertiary"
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
