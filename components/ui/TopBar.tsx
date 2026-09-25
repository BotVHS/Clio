"use client";

import { signOut } from "next-auth/react";
import Link from "next/link";
import { LogOut, Search } from "lucide-react";
import { NotificationBell } from "./NotificationBell";

interface TopBarProps {
  userName?: string | null;
}

export function TopBar({ userName }: TopBarProps) {
  async function handleSignOut() {
    // No fem servir callbackUrl absolut: darrere del reverse proxy de Docker,
    // NextAuth pot resoldre'l cap a l'adreça interna del contenidor en lloc del
    // domini públic. Naveguem nosaltres mateixos, sempre relatiu.
    await signOut({ redirect: false });
    window.location.href = "/login";
  }

  return (
    <header className="lg:hidden fixed top-0 left-0 right-0 z-40 bg-brand h-[48px] flex items-center justify-between px-16">
      <div className="flex flex-col leading-none">
        <span className="text-[9px] font-bold tracking-[1.5px] uppercase text-white/60">Aliança Catalana</span>
        <span className="text-[15px] font-bold tracking-tight text-white">Clio</span>
      </div>
      <div className="flex items-center gap-10">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("clio:open-search"))}
          className="p-6 text-white/60 hover:text-white transition-colors"
          aria-label="Cerca"
        >
          <Search size={18} />
        </button>
        <NotificationBell variant="mobile" />
        {userName && (
          <Link href="/compte" className="text-[12px] text-white/60 hover:text-white transition-colors">
            {userName.split(" ")[0]}
          </Link>
        )}
        <button
          onClick={handleSignOut}
          className="p-6 text-white/60 hover:text-white transition-colors"
          aria-label="Tancar sessió"
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}
