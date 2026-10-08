"use client";

import { signOut } from "next-auth/react";
import Link from "next/link";
import { LogOut, Search } from "lucide-react";
import { NotificationBell } from "./NotificationBell";
import { ImpersonacioMobil, type ImpersonacioInfo } from "@/components/master/ImpersonacioBanner";

interface TopBarProps {
  userName?: string | null;
  /** Usuari MASTER (no impersonant): insígnia com a la barra lateral d'escriptori */
  isMaster?: boolean;
  /** Impersonació activa: l'avís substitueix el logotip i «Sortir» el tancament de sessió */
  impersonacio?: ImpersonacioInfo | null;
}

export function TopBar({ userName, isMaster, impersonacio }: TopBarProps) {
  async function handleSignOut() {
    // No fem servir callbackUrl absolut: darrere del reverse proxy de Docker,
    // NextAuth pot resoldre'l cap a l'adreça interna del contenidor en lloc del
    // domini públic. Naveguem nosaltres mateixos, sempre relatiu.
    await signOut({ redirect: false });
    window.location.href = "/login";
  }

  return (
    <header className="lg:hidden print:!hidden fixed top-0 left-0 right-0 z-40 bg-brand h-[48px] flex items-center justify-between gap-10 px-16">
      {impersonacio ? (
        <ImpersonacioMobil info={impersonacio} />
      ) : (
        <div className="flex flex-col leading-none min-w-0">
          <span className="text-[9px] font-bold tracking-[1.5px] uppercase text-white/60">Aliança Catalana</span>
          <span className="flex items-center gap-6">
            <span className="text-[15px] font-bold tracking-tight text-white">Clio</span>
            {isMaster && (
              <Link
                href="/master"
                className="text-[9px] font-bold tracking-[1.5px] uppercase text-master px-6 py-2 rounded-small bg-master-accent leading-none"
                title="Categoria MASTER: accés complet"
                aria-label="Master · Consola Master"
              >
                Master
              </Link>
            )}
          </span>
        </div>
      )}
      <div className="flex items-center gap-10 shrink-0">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent("clio:open-search"))}
          className="p-6 text-white/60 hover:text-white transition-colors"
          aria-label="Cerca"
        >
          <Search size={18} />
        </button>
        <NotificationBell variant="mobile" />
        {userName && !impersonacio && (
          <Link href="/compte" className="text-[12px] text-white/60 hover:text-white transition-colors">
            {userName.split(" ")[0]}
          </Link>
        )}
        {!impersonacio && (
          <button
            onClick={handleSignOut}
            className="p-6 text-white/60 hover:text-white transition-colors"
            aria-label="Tancar sessió"
          >
            <LogOut size={18} />
          </button>
        )}
      </div>
    </header>
  );
}
