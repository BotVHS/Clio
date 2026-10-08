"use client";

import { Suspense } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";

/**
 * Programa electoral de l'espai municipal. L'accés el decideix el permís
 * «Programa electoral» del rol de l'usuari a l'espai (l'API també ho comprova).
 * El Suspense és el límit per als useSearchParams de les pàgines.
 */
export default function ProgramaLayout({ children }: { children: React.ReactNode }) {
  const { can } = useMunicipi();
  if (!can("programa")) {
    return <p className="text-[13px] text-text-secondary">El teu rol no permet veure el programa electoral d&apos;aquest municipi.</p>;
  }
  return (
    <Suspense fallback={<div className="max-w-6xl h-[160px] rounded-card bg-slate-200 animate-pulse motion-reduce:animate-none" />}>
      {children}
    </Suspense>
  );
}
