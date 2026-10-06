import type { ReactNode } from "react";
import { InstitucionsNav } from "./InstitucionsNav";

/** Bastida de les pàgines transversals d'Institucions (navegació + capçalera). */
export function PaginaInstitucions({ titol, descripcio, accions, children, ample = false }: { titol: string; descripcio?: string; accions?: ReactNode; children: ReactNode; ample?: boolean }) {
  return (
    <div className="pt-[52px]">
      <InstitucionsNav />
      <div className={`${ample ? "max-w-6xl" : "max-w-5xl"} mx-auto px-16 sm:px-24 py-20 space-y-16`}>
        <div className="flex items-start justify-between gap-12 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-[20px] font-bold text-text-primary leading-tight">{titol}</h1>
            {descripcio && <p className="text-[12px] text-text-tertiary mt-4 max-w-2xl">{descripcio}</p>}
          </div>
          {accions && <div className="flex items-center gap-8 flex-wrap">{accions}</div>}
        </div>
        {children}
      </div>
    </div>
  );
}
