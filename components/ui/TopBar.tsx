"use client";

import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

interface TopBarProps {
  userName?: string | null;
}

export function TopBar({ userName }: TopBarProps) {
  return (
    <header className="lg:hidden fixed top-0 left-0 right-0 z-40 bg-brand h-[48px] flex items-center justify-between px-16">
      <div className="flex flex-col leading-none">
        <span className="text-[9px] font-bold tracking-[1.5px] uppercase text-white/60">Aliança Catalana</span>
        <span className="text-[15px] font-bold tracking-tight text-white">Clio</span>
      </div>
      <div className="flex items-center gap-10">
        {userName && (
          <span className="text-[12px] text-white/60">{userName.split(" ")[0]}</span>
        )}
        <button
          onClick={() => signOut({ callbackUrl: `${window.location.origin}/login` })}
          className="p-6 text-white/60 hover:text-white transition-colors"
          aria-label="Tancar sessió"
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}
