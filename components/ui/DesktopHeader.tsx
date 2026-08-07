"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Bell, Search } from "lucide-react";
import { useState, useEffect } from "react";

const ROUTE_LABELS: Record<string, string> = {
  "/":          "Inici",
  "/agenda":    "Agenda",
  "/cerca":     "Cerca",
  "/cerca-ia":  "Cerca IA",
  "/admin":     "Administració",
  "/logs":      "Auditoria",
};

function getPageLabel(pathname: string): string {
  if (ROUTE_LABELS[pathname]) return ROUTE_LABELS[pathname];
  if (pathname.startsWith("/intervencio/")) return "Intervenció";
  if (pathname.startsWith("/admin")) return "Administració";
  if (pathname.startsWith("/logs")) return "Auditoria";
  return "";
}

function formatDesktopDate(): string {
  return new Date().toLocaleDateString("ca-ES", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

function UserAvatar({ name }: { name?: string | null }) {
  const initials = name
    ? name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()
    : "U";
  return (
    <div className="w-[32px] h-[32px] rounded-full bg-brand text-white text-[12px] font-bold flex items-center justify-center select-none shadow-card">
      {initials}
    </div>
  );
}

interface DesktopHeaderProps {
  userName?: string | null;
  userRole?: string | null;
}

export function DesktopHeader({ userName, userRole }: DesktopHeaderProps) {
  const pathname = usePathname();
  const [alertCount, setAlertCount] = useState(0);
  const label = getPageLabel(pathname);
  const date = formatDesktopDate();

  useEffect(() => {
    fetch("/api/alerts")
      .then((r) => r.ok ? r.json() : [])
      .then((data) => setAlertCount(Array.isArray(data) ? data.length : 0))
      .catch(() => {});
  }, [pathname]);

  return (
    <header className="hidden lg:flex fixed top-0 left-[220px] right-0 z-40 h-[52px] bg-surface border-b border-border items-center justify-between px-32 shadow-card">
      {/* Left: page label */}
      <div className="flex items-center gap-10">
        {label && (
          <span className="text-[13px] font-semibold text-text-primary">{label}</span>
        )}
      </div>

      {/* Right: date + alerts + user */}
      <div className="flex items-center gap-20">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("clio:open-search"))}
          className="flex items-center gap-8 px-10 py-6 rounded-small border border-border text-text-tertiary hover:text-text-primary hover:border-text-tertiary transition-colors"
          title="Cerca a tot Clio (Ctrl+K)"
        >
          <Search size={13} />
          <span className="hidden xl:inline text-[12px]">Cerca…</span>
          <kbd className="hidden xl:inline text-[10px] border border-border rounded-small px-4">Ctrl K</kbd>
        </button>

        <span className="text-[12px] text-text-tertiary capitalize hidden xl:block">{date}</span>

        {/* Alert bell */}
        <div className="relative">
          <Bell size={17} className={alertCount > 0 ? "text-brand" : "text-text-tertiary"} />
          {alertCount > 0 && (
            <span className="absolute -top-[4px] -right-[4px] w-[14px] h-[14px] rounded-full bg-brand text-white text-[9px] font-bold flex items-center justify-center">
              {alertCount > 9 ? "9+" : alertCount}
            </span>
          )}
        </div>

        {/* User */}
        <Link href="/compte" className="flex items-center gap-8 rounded-card px-6 py-4 -mx-6 -my-4 hover:bg-background transition-colors" title="El meu compte">
          <UserAvatar name={userName} />
          <div className="hidden xl:block">
            <p className="text-[12px] font-medium text-text-primary leading-none">{userName}</p>
            <p className="text-[10px] text-text-tertiary mt-1 leading-none capitalize">{userRole === "ADMIN" ? "Administrador" : "Assessor"}</p>
          </div>
        </Link>
      </div>
    </header>
  );
}
