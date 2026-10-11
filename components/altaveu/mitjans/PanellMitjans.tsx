"use client";

/**
 * Panell «Mitjans» de l'editor (docs/altaveu/v2-pla.md §11.1; el munta C).
 * Component autònom: només necessita el projecte actual i `onAfegeix`.
 *
 *   <PanellMitjans
 *     projecte={{ id, espaiSlug, recursIds }}
 *     onAfegeix={(recurs, on) => insereixAlCapcal(recurs, on)}
 *   />
 *
 * Pestanyes: Projecte · Biblioteca · Plens · Parlament · Drive · Pujar · YouTube · So.
 * Cada element es pot arrossegar a la línia de temps (HTML5, tipus MIME
 * `application/x-altaveu-recurs` amb `DragRecurs` en JSON: `recursId` o, per als
 * torns i fitxers que encara no són recursos, `crear` — l'editor ho resol amb
 * `resolDragRecurs` d'./api) o afegir al capçal amb «+» / doble clic
 * (Maj+clic: al final). `onAfegeix` sempre rep el RecursDetall (pot estar encara
 * en preparació: `recurs.estat`).
 */

import { useEffect, useMemo, useState } from "react";
import type { RecursDetall, RecursResum } from "@/lib/altaveu/api";
import { altaveuFetch, missatgeError, useMutacionsRecursos, useRecursos, type OnAfegeix } from "./api";
import { Buit, Cerca, FilaRecurs, TEMA } from "./comuns";
import { PestanyaDrive, PestanyaParlament, PestanyaPlens } from "./PestanyesFonts";
import { PujadaRecursos } from "./PujadaRecursos";
import { SelectorYoutube } from "./SelectorYoutube";

export type PestanyaMitjans = "projecte" | "biblioteca" | "plens" | "parlament" | "drive" | "pujar" | "youtube" | "so";

const PESTANYES: Array<{ id: PestanyaMitjans; label: string }> = [
  { id: "projecte", label: "Projecte" },
  { id: "biblioteca", label: "Biblioteca" },
  { id: "plens", label: "Plens" },
  { id: "parlament", label: "Parlament" },
  { id: "drive", label: "Drive" },
  { id: "pujar", label: "Pujar" },
  { id: "youtube", label: "YouTube" },
  { id: "so", label: "So" },
];

export interface PanellMitjansProps {
  /** Projecte obert a l'editor. `espaiSlug`: àmbit municipal (null = sense àmbit). `recursIds`: recursos que ja fa servir l'edició (per refrescar la pestanya Projecte). */
  projecte: { id: string; espaiSlug: string | null; recursIds?: string[] };
  /** Afegeix un recurs a l'edició: al capçal o al final, amb l'interval (temps del recurs) i el rol d'àudio suggerit. */
  onAfegeix: (recurs: RecursDetall, on: OnAfegeix) => void;
  /** Pestanyes visibles (per defecte totes). P. ex. un compte municipiOnly: ["projecte", "biblioteca", "plens", "pujar", "so"]. */
  pestanyes?: PestanyaMitjans[];
  /** Pestanya inicial (p. ex. «biblioteca» en omplir una ranura) */
  inicial?: PestanyaMitjans;
  className?: string;
}

export function PanellMitjans({ projecte, onAfegeix, pestanyes, inicial = "projecte", className = "" }: PanellMitjansProps) {
  const t = TEMA.fosc;
  const visibles = useMemo(() => PESTANYES.filter((p) => !pestanyes || pestanyes.includes(p.id)), [pestanyes]);
  const [actiu, setActiu] = useState<PestanyaMitjans>(visibles.some((p) => p.id === inicial) ? inicial : visibles[0]?.id ?? "projecte");
  const [error, setError] = useState<string | null>(null);
  const [afegint, setAfegint] = useState<string | null>(null);
  const { accio } = useMutacionsRecursos();

  /** Llegeix el detall (a través del projecte) i el passa a l'editor. */
  async function afegeixRecurs(r: RecursResum, on: Omit<OnAfegeix, "lloc"> = {}, lloc: OnAfegeix["lloc"] = "capcal") {
    setAfegint(r.id);
    setError(null);
    try {
      const { recurs } = await altaveuFetch<{ recurs: RecursDetall }>(`/api/altaveu/recursos/${encodeURIComponent(r.id)}?projecte=${encodeURIComponent(projecte.id)}`);
      onAfegeix(recurs, { lloc, ...on });
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut afegir"));
    } finally {
      setAfegint(null);
    }
  }

  const fontProps = { tema: "fosc" as const, projecteId: projecte.id, espaiSlug: projecte.espaiSlug, onAfegeix };

  return (
    <section aria-label="Mitjans" className={`flex flex-col min-h-0 h-full ${t.fons} text-[12px] ${className}`}>
      <div role="tablist" aria-label="Fonts de mitjans" className={`flex items-center gap-12 h-[28px] px-10 shrink-0 border-b ${t.linia} overflow-x-auto hide-scrollbar`}>
        {visibles.map((p) => {
          const on = p.id === actiu;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setActiu(p.id)}
              className={`relative h-full shrink-0 text-[12px] ${on ? "text-studio-text font-semibold" : "text-studio-text-2 hover:text-studio-text"} ${t.focus}`}
            >
              {p.label}
              {on && <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-accent" aria-hidden />}
            </button>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="px-10 py-4 text-[11px] text-danger border-b border-studio-line">
          {error}
        </p>
      )}
      <div role="tabpanel" className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {actiu === "projecte" && <LlistaRecursos filtres={{ projecte: projecte.id, n: projecte.recursIds?.length }} buit="Encara no hi ha mitjans en aquest projecte." onAfegeix={afegeixRecurs} afegint={afegint} onReintenta={(id) => accio.mutate({ id, accio: "reintentar" })} />}
        {actiu === "biblioteca" && <Biblioteca espaiSlug={projecte.espaiSlug} onAfegeix={afegeixRecurs} afegint={afegint} onReintenta={(id) => accio.mutate({ id, accio: "reintentar" })} />}
        {actiu === "plens" && <PestanyaPlens {...fontProps} />}
        {actiu === "parlament" && <PestanyaParlament {...fontProps} />}
        {actiu === "drive" && <PestanyaDrive {...fontProps} />}
        {actiu === "pujar" && (
          <div className="p-8">
            <PujadaRecursos tema="fosc" espaiSlug={projecte.espaiSlug} onPujat={(r) => onAfegeix(r, { lloc: "capcal", rol: r.tipus === "AUDIO" ? "veu" : undefined })} />
          </div>
        )}
        {actiu === "youtube" && (
          <div className="p-8">
            <SelectorYoutube tema="fosc" espaiSlug={projecte.espaiSlug} projecteId={projecte.id} onCreat={(r) => onAfegeix(r, { lloc: "capcal" })} />
          </div>
        )}
        {actiu === "so" && (
          <LlistaRecursos
            filtres={{ origen: "BIBLIOTECA", tipus: "AUDIO" }}
            buit="La biblioteca de so encara s'està preparant."
            onAfegeix={(r, on, lloc) => afegeixRecurs(r, { ...on, rol: /^efecte/.test(r.origenRef ?? "") ? "efectes" : "musica" }, lloc)}
            afegint={afegint}
          />
        )}
      </div>
    </section>
  );
}

function LlistaRecursos({
  filtres,
  buit,
  onAfegeix,
  afegint,
  onReintenta,
}: {
  /** `n`: només per refrescar quan canvien els recursos de l'edició */
  filtres: Parameters<typeof useRecursos>[0] & { n?: number };
  buit: string;
  onAfegeix: (r: RecursResum, on: Omit<OnAfegeix, "lloc">, lloc: OnAfegeix["lloc"]) => void;
  afegint: string | null;
  onReintenta?: (id: string) => void;
}) {
  const q = useRecursos(filtres);
  const recursos = q.data?.recursos ?? [];
  if (q.isLoading) return <Buit tema="fosc">Carregant…</Buit>;
  if (q.isError) return <Buit tema="fosc">{missatgeError(q.error, "No s'han pogut carregar els mitjans")}</Buit>;
  if (!recursos.length) return <Buit tema="fosc">{buit}</Buit>;
  return (
    <ul className="divide-y divide-studio-line">
      {recursos.map((r) => (
        <FilaRecurs key={r.id} r={r} tema="fosc" afegint={afegint === r.id} onAfegeix={() => onAfegeix(r, {}, "capcal")} onReintenta={onReintenta ? () => onReintenta(r.id) : undefined} />
      ))}
    </ul>
  );
}

function Biblioteca({ espaiSlug, onAfegeix, afegint, onReintenta }: { espaiSlug: string | null; onAfegeix: (r: RecursResum, on: Omit<OnAfegeix, "lloc">, lloc: OnAfegeix["lloc"]) => void; afegint: string | null; onReintenta: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [tipus, setTipus] = useState<"" | "VIDEO" | "AUDIO" | "IMATGE">("");
  const [qd, setQd] = useState("");
  useEffect(() => {
    const id = window.setTimeout(() => setQd(q.trim()), 300);
    return () => window.clearTimeout(id);
  }, [q]);
  return (
    <div>
      <div className="p-8 flex items-center gap-6">
        <Cerca
          tema="fosc"
          valor={q}
          onChange={setQ}
          placeholder="Cerca mitjans"
          className="flex-1"
        />
        <select value={tipus} onChange={(e) => setTipus(e.target.value as typeof tipus)} aria-label="Tipus" className={`${TEMA.fosc.camp} ${TEMA.fosc.focus} w-auto`}>
          <option value="">Tot</option>
          <option value="VIDEO">Vídeo</option>
          <option value="AUDIO">Àudio</option>
          <option value="IMATGE">Imatge</option>
        </select>
      </div>
      <LlistaRecursos
        filtres={{ ambit: espaiSlug ? `mun:${espaiSlug}` : undefined, tipus: tipus || undefined, q: qd || undefined, limit: 60 }}
        buit={qd ? "Cap mitjà amb aquest nom." : "Encara no tens mitjans."}
        onAfegeix={onAfegeix}
        afegint={afegint}
        onReintenta={onReintenta}
      />
    </div>
  );
}
