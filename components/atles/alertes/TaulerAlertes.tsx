"use client";

/**
 * Tauler d'alertes i progrés cap a les municipals (/atles/alertes): progrés i calendari,
 * alertes amb accions, radar d'oportunitat i escenaris D'Hondt. Vista i àmbit a la URL
 * (?vista=, ?ambit=) perquè es puguin compartir enllaços.
 */

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BellRing, Calculator, Flag, Radar } from "lucide-react";
import { ATLES_API, type AtlesAmbitResum, type AtlesFitxaAmbit } from "@/lib/atles-contracte";
import { useAtlesDades } from "@/components/atles/fitxa/base/api";
import { SelectorAmbit } from "@/components/atles/fitxa/base/SelectorAmbit";
import { CapcaleraPagina, Segmentat } from "@/components/atles/fitxa/base/ui";
import { ProgresMunicipals } from "./ProgresMunicipals";
import { LlistaAlertes } from "./LlistaAlertes";
import { RadarOportunitat } from "./RadarOportunitat";
import { EscenarisDhondt } from "./EscenarisDhondt";

type Vista = "progres" | "alertes" | "radar" | "escenaris";
const VISTES: Vista[] = ["progres", "alertes", "radar", "escenaris"];

export function TaulerAlertes({ potGestionar }: { potGestionar: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const vista: Vista = VISTES.includes(sp.get("vista") as Vista) ? (sp.get("vista") as Vista) : sp.get("ambit") ? "alertes" : "progres";
  const ambitId = sp.get("ambit");
  const { dades: fitxa } = useAtlesDades<AtlesFitxaAmbit>(ambitId ? ATLES_API.ambit(ambitId) : null);
  const ambit = useMemo(() => (ambitId ? { id: ambitId, nom: fitxa?.ambit.nom ?? ambitId } : null), [ambitId, fitxa]);

  const posa = useCallback(
    (canvis: Record<string, string | null>) => {
      const q = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(canvis)) {
        if (v) q.set(k, v);
        else q.delete(k);
      }
      const s = q.toString();
      router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false });
    },
    [router, pathname, sp]
  );

  return (
    <div className="max-w-[1200px] w-full mx-auto space-y-16 pb-40">
      <CapcaleraPagina
        titol="Alertes i progrés"
        descripcio="Què falta per arribar a les municipals: fites del calendari, persones que calen per completar les llistes, alertes estatutàries i on hi ha més oportunitat."
        accions={
          <div className="w-full sm:w-[300px]">
            <SelectorAmbit
              compacte
              valor={ambit}
              onTria={(a: AtlesAmbitResum | null) => posa({ ambit: a?.id ?? null })}
              tipus={["VEGUERIA", "DEMARCACIO", "MUNICIPI", "DISTRICTE", "ALTRE"]}
              etiqueta="Filtra per àmbit"
              placeholder="Filtra per comarca o vegueria…"
            />
          </div>
        }
      />
      <Segmentat<Vista>
        etiqueta="Vistes del tauler"
        valor={vista}
        onChange={(v) => posa({ vista: v === "progres" ? null : v })}
        opcions={[
          { id: "progres", label: "Progrés i calendari", icona: Flag },
          { id: "alertes", label: "Alertes", icona: BellRing },
          { id: "radar", label: "Radar d'oportunitat", icona: Radar },
          { id: "escenaris", label: "Escenaris D'Hondt", icona: Calculator },
        ]}
      />
      <div role="tabpanel" aria-label={vista}>
        {vista === "progres" && <ProgresMunicipals ambitId={ambitId} />}
        {vista === "alertes" && <LlistaAlertes ambitId={ambitId} potGestionar={potGestionar} />}
        {vista === "radar" && <RadarOportunitat ambitId={ambitId} />}
        {vista === "escenaris" && <EscenarisDhondt ambitId={ambitId} />}
      </div>
    </div>
  );
}
