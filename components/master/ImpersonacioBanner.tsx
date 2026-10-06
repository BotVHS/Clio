"use client";

import { useEffect, useState } from "react";
import { Eye, LogOut } from "lucide-react";

interface Props {
  /** Usuari que s'està veient */
  nom: string;
  email: string;
  /** MASTER real */
  masterNom: string;
  /** ms epoch */
  expiraAt: number;
}

/**
 * Avís persistent d'impersonació (MASTER): marc de color a tota la pantalla i
 * barra flotant amb el nom de l'usuari, el temps restant i «Sortir».
 * Es renderitza des de app/(app)/layout.tsx a totes les pàgines.
 */
export function ImpersonacioBanner({ nom, email, masterNom, expiraAt }: Props) {
  const [ara, setAra] = useState(() => Date.now());
  const [sortint, setSortint] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setAra(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const minuts = Math.max(0, Math.ceil((expiraAt - ara) / 60_000));

  // Caducada: el servidor ja la tanca; es recarrega per tornar a ser el MASTER
  useEffect(() => {
    if (expiraAt <= ara) window.location.href = "/master";
  }, [expiraAt, ara]);

  async function sortir() {
    setSortint(true);
    setError(null);
    try {
      const res = await fetch("/api/master/impersonacio", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error ?? "No s'ha pogut sortir");
      window.location.href = typeof data.redirect === "string" ? data.redirect : "/master";
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut sortir");
      setSortint(false);
    }
  }

  return (
    <>
      {/* Marc de tota la pantalla: impossible oblidar que s'està impersonant */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[90] border-4 border-amber-500" />
      <div
        role="status"
        aria-live="polite"
        className="fixed z-[100] left-1/2 -translate-x-1/2 bottom-[88px] lg:bottom-auto lg:top-10 w-[calc(100%-24px)] max-w-[640px] flex items-center gap-12 rounded-card bg-amber-500 text-[#1F1300] px-14 py-8 shadow-card-hover"
      >
        <Eye size={16} className="shrink-0" />
        <p className="text-[12px] leading-tight min-w-0 flex-1">
          <span className="font-semibold">Estàs veient Clio com a {nom}</span>
          <span className="hidden sm:inline opacity-80"> · {email}</span>
          <span className="block opacity-80">
            Impersonació de {masterNom} · {minuts} min restants · accions sensibles bloquejades
          </span>
          {error && <span className="block font-semibold">{error}</span>}
        </p>
        <button
          type="button"
          onClick={sortir}
          disabled={sortint}
          className="shrink-0 flex items-center gap-6 rounded-small bg-[#1F1300] text-amber-100 hover:bg-black px-10 py-6 text-[12px] font-semibold transition-colors disabled:opacity-60"
        >
          <LogOut size={13} />
          {sortint ? "Sortint…" : "Sortir"}
        </button>
      </div>
    </>
  );
}
