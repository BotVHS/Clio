"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { Landmark, LogOut } from "lucide-react";

/**
 * Barra superior per als comptes exclusius de municipi: sense navegació de Clio.
 * En tancar la sessió es recarrega l'adreça actual: el middleware hi serveix el
 * login del municipi (o el genèric de /municipi).
 */
export function MunicipiOnlyTopBar({ userName }: { userName: string }) {
  async function handleSignOut() {
    await signOut({ redirect: false });
    window.location.reload();
  }

  return (
    <header className="print:!hidden sticky top-0 z-40 bg-gradient-to-r from-slate-700 to-slate-900 h-[52px] flex items-center justify-between px-16 lg:px-40">
      <Link href="/municipi" className="flex items-center gap-10">
        <div className="w-[28px] h-[28px] rounded-small bg-white/15 flex items-center justify-center">
          <Landmark size={15} className="text-white" />
        </div>
        <div className="flex flex-col leading-none">
          <span className="text-[9px] font-bold tracking-[1.5px] uppercase text-white/60">Espai municipal</span>
          <span className="text-[14px] font-bold tracking-tight text-white">Municipis</span>
        </div>
      </Link>
      <div className="flex items-center gap-12">
        <span className="hidden sm:block text-[12px] text-white/70">{userName}</span>
        <button
          onClick={handleSignOut}
          className="p-6 text-white/60 hover:text-white transition-colors"
          aria-label="Tancar sessió"
          title="Tancar sessió"
        >
          <LogOut size={18} />
        </button>
      </div>
    </header>
  );
}
