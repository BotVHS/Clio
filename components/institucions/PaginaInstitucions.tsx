import type { ReactNode } from "react";
import { InstitucionsNav } from "./InstitucionsNav";
import { PageHeader } from "./ui";

/** Bastida de les pàgines transversals d'Institucions (navegació + capçalera). */
export function PaginaInstitucions({ titol, descripcio, accions, children, ample = false }: { titol: string; descripcio?: string; accions?: ReactNode; children: ReactNode; ample?: boolean }) {
  return (
    <div className="pt-[52px]">
      <InstitucionsNav />
      <div className={`${ample ? "max-w-[1180px]" : "max-w-[1024px]"} mx-auto px-16 sm:px-28 py-20 sm:py-24 space-y-20`}>
        <PageHeader eyebrow="Institucions" title={titol} subtitle={descripcio} actions={accions} />
        {children}
      </div>
    </div>
  );
}
