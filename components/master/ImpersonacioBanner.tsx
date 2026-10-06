"use client";

import { useEffect, useState } from "react";
import { Eye, LogOut } from "lucide-react";

/** Dades de la impersonació activa (vegeu lib/impersonacio.ts). */
export interface ImpersonacioInfo {
  /** Usuari que s'està veient */
  nom: string;
  email: string;
  /** MASTER real */
  masterNom: string;
  /** ms epoch */
  expiraAt: number;
}

/**
 * Estat compartit dels avisos d'impersonació: minuts restants (es refresca
 * cada 15 s), sortida i redirecció automàtica quan caduca.
 */
function useImpersonacio(expiraAt: number) {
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

  return { minuts, sortint, error, sortir };
}

const TEXT_FOSC = "text-[#1F1300]";

function BotoSortir({ sortint, onClick, compacte }: { sortint: boolean; onClick: () => void; compacte?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={sortint}
      aria-label="Sortir de la impersonació"
      className={`shrink-0 inline-flex items-center justify-center gap-6 rounded-small bg-[#1F1300] text-amber-100 hover:bg-black font-semibold transition-colors motion-reduce:transition-none disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F1300] focus-visible:ring-offset-2 focus-visible:ring-offset-amber-500 ${
        compacte ? "h-[32px] px-10 text-[12px]" : "h-[26px] px-10 text-[12px]"
      }`}
    >
      <LogOut size={13} aria-hidden />
      {sortint ? "Sortint…" : "Sortir"}
    </button>
  );
}

/**
 * Marc ambre de tota la pantalla: impossible oblidar que s'està impersonant.
 * Decoratiu (no captura clics) i a la vora, de manera que no tapa contingut.
 */
export function ImpersonacioMarc() {
  return <div aria-hidden className="pointer-events-none fixed inset-0 z-[90] border-4 border-amber-500" />;
}

/**
 * Avís integrat a la capçalera d'escriptori (DesktopHeader). Ocupa l'espai de
 * l'etiqueta de pàgina, així no tapa ni la cerca ni la data.
 */
export function ImpersonacioDesktop({ info }: { info: ImpersonacioInfo }) {
  const { minuts, sortint, error, sortir } = useImpersonacio(info.expiraAt);
  return (
    <div
      className={`flex items-center gap-10 min-w-0 h-[36px] pl-10 pr-5 rounded-small bg-amber-500 ${TEXT_FOSC}`}
      title={`${info.email} · impersonació de ${info.masterNom} · accions sensibles bloquejades`}
    >
      <Eye size={15} className="shrink-0" aria-hidden />
      <p role="status" aria-live="polite" className="min-w-0 truncate text-[12px] leading-tight">
        <span className="font-semibold">Veient Clio com a {info.nom}</span>
        <span className="opacity-80"> · {minuts} min restants</span>
        <span className="hidden 2xl:inline opacity-80"> · accions sensibles bloquejades</span>
        {error && <span className="font-semibold"> · {error}</span>}
      </p>
      <BotoSortir sortint={sortint} onClick={sortir} />
    </div>
  );
}

/**
 * Avís integrat a la barra superior mòbil (TopBar): substitueix el logotip;
 * «Sortir» ocupa el lloc del botó de tancar sessió.
 */
export function ImpersonacioMobil({ info }: { info: ImpersonacioInfo }) {
  const { minuts, sortint, error, sortir } = useImpersonacio(info.expiraAt);
  const nomCurt = info.nom.split(" ")[0] || info.nom;
  return (
    <div className={`flex items-center gap-8 min-w-0 flex-1 h-[40px] pl-8 pr-4 rounded-small bg-amber-500 ${TEXT_FOSC}`}>
      <Eye size={14} className="shrink-0" aria-hidden />
      <p role="status" aria-live="polite" className="min-w-0 flex-1 text-[11px] leading-tight">
        <span className="block font-semibold truncate" title={info.nom}>
          <span className="sr-only">Estàs veient Clio </span>Com a {nomCurt}
        </span>
        <span className="block truncate opacity-80">{error ?? `${minuts} min restants`}</span>
      </p>
      <BotoSortir sortint={sortint} onClick={sortir} compacte />
    </div>
  );
}

/**
 * Franja d'impersonació a tota l'amplada, dins del flux del document (no tapa
 * res). Per als dissenys sense DesktopHeader/TopBar (comptes només MCP o només
 * municipi), dins d'un contenidor `sticky top-0` juntament amb la seva barra.
 */
export function ImpersonacioBanner({ info }: { info: ImpersonacioInfo }) {
  const { minuts, sortint, error, sortir } = useImpersonacio(info.expiraAt);
  return (
    <div className={`flex items-center gap-10 bg-amber-500 ${TEXT_FOSC} px-16 lg:px-40 py-6 pt-[max(6px,env(safe-area-inset-top))]`}>
      <Eye size={15} className="shrink-0" aria-hidden />
      <p role="status" aria-live="polite" className="min-w-0 flex-1 text-[12px] leading-tight">
        <span className="font-semibold">Estàs veient Clio com a {info.nom}</span>
        <span className="hidden sm:inline opacity-80"> · {info.email}</span>
        <span className="block opacity-80">
          Impersonació de {info.masterNom} · {minuts} min restants · accions sensibles bloquejades
        </span>
        {error && <span className="block font-semibold">{error}</span>}
      </p>
      <BotoSortir sortint={sortint} onClick={sortir} compacte />
    </div>
  );
}
