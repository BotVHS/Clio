"use client";

/**
 * Plantilles de text (protestes, reclamacions, escrits a la Junta) emplenades amb les dades
 * de la mesa, per copiar, llegir en veu alta, compartir o imprimir per duplicat.
 */

import { ChevronRight, FileText } from "lucide-react";
import { PLANTILLES, plantilla } from "@/lib/diad-plantilles";
import { TextPlantilla } from "../TextPlantilla";
import { EnllacCamp } from "../navegacio";
import { CapcaleraPantalla, EstatBuit } from "../ui";

export function PlantillaPantalla({ id }: { id: string | null }) {
  if (id) {
    const p = plantilla(id);
    if (!p) return <EstatBuit icona={FileText} titol="No hem trobat aquesta plantilla" />;
    return (
      <>
        <CapcaleraPantalla titol={p.titol.ca} subtitol={p.us} enrere="/plantilla" />
        <TextPlantilla id={p.id} />
      </>
    );
  }
  return (
    <>
      <CapcaleraPantalla titol="Plantilles" subtitol="Textos per llegir, dictar o presentar per duplicat" enrere="/guia" />
      <ul className="overflow-hidden rounded-card border border-border bg-surface">
        {PLANTILLES.map((p) => (
          <li key={p.id} className="border-b border-border last:border-b-0">
            <EnllacCamp a={`/plantilla/${p.id}`} className="flex min-h-[64px] items-center gap-10 px-14 py-10 hover:bg-background">
              <span className="w-[40px] shrink-0 font-mono text-[12px] font-semibold text-text-secondary">{p.id}</span>
              <span className="flex flex-1 flex-col">
                <span className="text-[15px] font-semibold text-text-primary">{p.titol.ca}</span>
                <span className="text-[13px] text-text-secondary">{p.us}</span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-text-secondary" aria-hidden="true" />
            </EnllacCamp>
          </li>
        ))}
      </ul>
    </>
  );
}
