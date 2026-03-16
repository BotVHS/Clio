"use client";

import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

interface TopBarProps {
  userName?: string | null;
}

export function TopBar({ userName }: TopBarProps) {
  return (
    <header className="lg:hidden fixed top-0 left-0 right-0 z-40 bg-surface border-b border-border h-[48px] flex items-center justify-between px-16">
      <span className="text-[15px] font-bold tracking-tight text-text-primary">Clio</span>
      <div className="flex items-center gap-10">
        {userName && (
          <span className="text-[12px] text-text-tertiary">{userName.split(" ")[0]}</span>
        )}
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="p-6 text-text-tertiary hover:text-text-primary transition-colors"
          aria-label="Tancar sessió"
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}
