"use client";

/**
 * E2/E10: galeria de gràfics de dades i comptadors, i lector de les votacions
 * de l'anàlisi del ple (colors dels grups).
 */

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { propsGraficDe } from "@/lib/altaveu/capes/grafic-dades";
import { GRAFICS_DADES, NOMS_GRAFICS_DADES } from "@/lib/altaveu/cataleg/grafics";
import type { PleAmbVotacions, VotacioPle } from "@/lib/altaveu/grafics/votacions";
import { useEditor } from "../EditorContext";
import { FOCUS, Seleccio } from "../ui";
import { BotoGaleria, MiniaturaCapa, altaveuFetch, insereixCapa } from "./comuns";

export function GaleriaDades() {
  const c = useEditor();
  return (
    <div className="pb-10">
      <div className="px-10 py-8 grid grid-cols-3 gap-4">
        {GRAFICS_DADES.map((g) => {
          const props = propsGraficDe(g);
          return (
            <BotoGaleria key={g} nom={NOMS_GRAFICS_DADES[g]} disabled={!c.editable} onClick={() => insereixCapa(c, "grafic-dades", props as unknown as Record<string, unknown>, { nom: NOMS_GRAFICS_DADES[g] })}>
              <MiniaturaCapa capa="grafic-dades" props={props as unknown as Record<string, unknown>} t={4} w={72} h={56} />
            </BotoGaleria>
          );
        })}
      </div>
      <VotacionsPle />
    </div>
  );
}

/** Votacions de l'anàlisi del ple → gràfic «votacio» */
function VotacionsPle() {
  const c = useEditor();
  const plens = useQuery({ queryKey: ["altaveu", "votacions"], queryFn: () => altaveuFetch<{ plens: PleAmbVotacions[] }>("/api/altaveu/votacions").then((r) => r.plens), staleTime: 60_000 });
  const llista = plens.data ?? [];
  const [pleId, setPleId] = useState<string>(c.projecte.ple?.id ?? "");
  const actiu = pleId || llista[0]?.id || "";
  const vots = useQuery({
    queryKey: ["altaveu", "votacions", actiu],
    queryFn: () => altaveuFetch<{ votacions: VotacioPle[] }>(`/api/altaveu/votacions?pleId=${encodeURIComponent(actiu)}`).then((r) => r.votacions),
    enabled: !!actiu,
    staleTime: 60_000,
  });
  if (!plens.isLoading && !llista.length && !c.projecte.ple) return null;
  return (
    <section className="border-t border-studio-line pt-8">
      <h3 className="px-10 pb-6 text-[11px] font-semibold text-studio-text-2">Votacions del ple</h3>
      {llista.length > 0 && (
        <div className="px-10 pb-6">
          <Seleccio label="Ple" valor={actiu} opcions={llista.map((p) => ({ id: p.id, nom: `${p.titol}${p.data ? ` · ${p.data}` : ""}` }))} onChange={setPleId} />
        </div>
      )}
      {vots.isLoading && <p className="px-10 text-[12px] text-studio-text-3">Carregant…</p>}
      {vots.data && !vots.data.length && <p className="px-10 text-[12px] text-studio-text-3">Aquest ple no té votacions a l&apos;anàlisi.</p>}
      <ul className="px-10 space-y-1">
        {(vots.data ?? []).map((v) => (
          <li key={v.index}>
            <button
              type="button"
              disabled={!c.editable}
              onClick={() => insereixCapa(c, "grafic-dades", { ...propsGraficDe("votacio"), titol: "", votacio: v.votacio } as unknown as Record<string, unknown>, { nom: "Votació" })}
              className={`w-full min-h-28 px-6 py-4 flex items-center gap-8 rounded-[4px] hover:bg-studio-4 text-left disabled:opacity-35 ${FOCUS}`}
              title={v.punt}
            >
              <span className="flex gap-1 shrink-0" aria-hidden>
                {v.votacio.grups.slice(0, 6).map((g, i) => (
                  <span key={i} className="w-6 h-12 rounded-[1px]" style={{ background: g.color }} />
                ))}
              </span>
              <span className="flex-1 min-w-0 truncate text-[12px] text-studio-text">{v.punt}</span>
              <span className="text-[11px] text-studio-text-3 shrink-0">{v.resultat === "APROVAT" ? "Aprovada" : v.resultat === "REBUTJAT" ? "Rebutjada" : v.resultat === "RETIRAT" ? "Retirada" : ""}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
