"use client";

import { signOut } from "next-auth/react";
import { LogOut } from "lucide-react";

export function McpOnlyTopBar() {
  async function handleSignOut() {
    // Naveguem nosaltres mateixos (relatiu), no via callbackUrl — vegeu TopBar.tsx.
    await signOut({ redirect: false });
    window.location.href = "/login";
  }

  return (
    <header className="sticky top-0 z-40 bg-brand h-[48px] flex items-center justify-between px-16">
      <div className="flex flex-col leading-none">
        <span className="text-[9px] font-bold tracking-[1.5px] uppercase text-white/60">Aliança Catalana</span>
        <span className="text-[15px] font-bold tracking-tight text-white">Clio · Accés MCP</span>
      </div>
      <button
        onClick={handleSignOut}
        className="p-6 text-white/60 hover:text-white transition-colors"
        aria-label="Tancar sessió"
      >
        <LogOut size={18} />
      </button>
    </header>
  );
}
