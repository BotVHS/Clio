"use client";

import { CalendarClock } from "lucide-react";
import type { AtlesKpi } from "@/lib/atles-contracte";
import { diesEntre, quartDiumengeMaig } from "@/lib/atles-calendari";
import { dataCurta } from "./format";

/**
 * Comptador fins a les municipals. Fa servir l'elecció activa del KPI i, si l'API no
 * respon, la data estimada (quart diumenge de maig de 2027, LOREG art. 42.3).
 */
export function CompteEnrere({ eleccio, compacte }: { eleccio: AtlesKpi["eleccio"] | null | undefined; compacte?: boolean }) {
  const avui = new Date().toISOString().slice(0, 10);
  const estimada = !eleccio;
  const data = eleccio?.data ?? quartDiumengeMaig(2027);
  const nom = eleccio?.nom ?? "Municipals 2027";
  const dies = eleccio?.diesFins ?? diesEntre(avui, data);
  const fita = eleccio?.seguentFita ?? null;
  const passat = dies < 0;

  return (
    <div className={`flex items-center gap-10 ${compacte ? "" : "rounded-card border border-border bg-surface px-14 py-10 shadow-card"}`}>
      <span className="w-32 h-32 rounded-small bg-brand-light text-brand flex items-center justify-center shrink-0">
        <CalendarClock size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-text-primary leading-tight">
          <span className="font-semibold">{nom}</span>
          {passat ? (
            <span className="text-text-secondary"> · ja s&apos;han celebrat</span>
          ) : (
            <>
              {" · "}
              <span className="font-bold tabular-nums">{dies === 0 ? "avui" : dies === 1 ? "demà" : `falten ${dies.toLocaleString("ca-ES")} dies`}</span>
            </>
          )}
        </p>
        <p className="text-[11px] text-text-secondary truncate">
          {dataCurta(data)}
          {estimada && " (data estimada)"}
          {fita && fita.diesFins >= 0 && (
            <>
              {" · Propera fita: "}
              <span className="text-text-primary font-medium">{fita.nom}</span>
              {` ${fita.diesFins === 0 ? "avui" : `en ${fita.diesFins} ${fita.diesFins === 1 ? "dia" : "dies"}`}`}
            </>
          )}
        </p>
      </div>
    </div>
  );
}
