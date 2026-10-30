"use client";

/**
 * Diàleg «Canvia l'orador» d'una intervenció de la transcripció pròpia
 * (WhisperX): assigna una persona a NOMÉS aquesta intervenció (mana sobre
 * l'atribució automàtica) o a tota la veu de la diarització, la marca com a
 * «sense identificar» o en treu la correcció.
 */

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/Toast";
import { nomParlantIa } from "@/lib/parlament-transcripcio-ia-estats";
import { ActionButton, Modal, SearchInput } from "../ui";
import type { VisorOrador, VisorSegment } from "./tipus";

type Abast = "intervencio" | "veu";

export function CanviOrador({
  apiBase,
  sessioId,
  segment,
  orador,
  onClose,
}: {
  apiBase: string;
  sessioId: string;
  segment: VisorSegment;
  orador: VisorOrador | undefined;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { success, error } = useToast();
  const url = `${apiBase}/sessions/${encodeURIComponent(sessioId)}/transcripcio-ia`;
  const p = segment.parlantIa!;
  const [q, setQ] = useState("");
  const [tria, setTria] = useState<string | null>(null);
  const [abast, setAbast] = useState<Abast>("intervencio");
  const [desant, setDesant] = useState(false);

  const estat = useQuery({
    queryKey: ["parlament-transcripcio-ia", url],
    queryFn: async (): Promise<{ persones: Array<{ codi: string; nom: string }> }> => {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
  });
  useEffect(() => setTria(null), [q]);
  const persones = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("ca");
    const totes = estat.data?.persones ?? [];
    return (t ? totes.filter((x) => x.nom.toLocaleLowerCase("ca").includes(t)) : totes).slice(0, 200);
  }, [estat.data, q]);

  async function envia(cos: Record<string, unknown>, missatge: string) {
    setDesant(true);
    try {
      const base = abast === "veu" && p.speaker ? { speaker: p.speaker } : { segments: p.segments };
      const r = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transcripcioId: p.transcripcioId, ...base, ...cos }) });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      success(missatge);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["parlament-ple-visor", apiBase, sessioId] }),
        qc.invalidateQueries({ queryKey: ["parlament-transcripcio-ia", url] }),
      ]);
      onClose();
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut corregir l'orador");
    } finally {
      setDesant(false);
    }
  }

  const veu = p.speaker ? nomParlantIa(p.speaker) : null;
  const nSeg = p.segments?.length ?? 0;
  return (
    <Modal open onClose={() => !desant && onClose()} title="Canvia l'orador" subtitle={`Ara: ${orador?.nom ?? "sense identificar"}${veu ? ` · veu «${veu}»` : ""}`} width={520}>
      <div className="space-y-12 text-[13px]">
        <fieldset className="space-y-6">
          <legend className="text-[12px] font-semibold text-text-secondary mb-4">A què s&apos;aplica</legend>
          <label className="flex items-start gap-8">
            <input type="radio" name="abast" className="mt-[3px]" checked={abast === "intervencio"} disabled={!nSeg} onChange={() => setAbast("intervencio")} />
            <span>
              Només aquesta intervenció
              <span className="block text-[12px] text-text-secondary">Mana sobre l&apos;atribució automàtica (text oficial, Canal o Qwen).</span>
            </span>
          </label>
          {p.speaker && (
            <label className="flex items-start gap-8">
              <input type="radio" name="abast" className="mt-[3px]" checked={abast === "veu"} onChange={() => setAbast("veu")} />
              <span>
                Tota la veu «{veu}» d&apos;aquest vídeo
                <span className="block text-[12px] text-text-secondary">Totes les intervencions que la diarització ha atribuït a aquesta veu (llevat de les corregides una per una).</span>
              </span>
            </label>
          )}
        </fieldset>

        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un diputat o membre del Govern…" aria-label="Cerca la persona" autoFocus />
        <div role="listbox" aria-label="Persones" className="max-h-[42vh] overflow-y-auto rounded-small border border-border divide-y divide-border">
          {estat.isLoading ? (
            <p className="p-10 text-[12px] text-text-tertiary">Carregant…</p>
          ) : estat.isError ? (
            <p className="p-10 text-[12px] text-red-700">No s&apos;ha pogut carregar la llista de persones.</p>
          ) : persones.length === 0 ? (
            <p className="p-10 text-[12px] text-text-tertiary">Cap persona coincideix.</p>
          ) : (
            persones.map((x) => (
              <button
                key={x.codi}
                type="button"
                role="option"
                aria-selected={tria === x.codi}
                onClick={() => setTria(x.codi)}
                onDoubleClick={() => void envia({ codi: x.codi }, `Orador: ${x.nom}`)}
                className={`w-full text-left px-10 py-7 text-[13px] ${tria === x.codi ? "bg-brand-light text-brand font-semibold" : "hover:bg-background text-text-primary"}`}
              >
                {x.nom}
              </button>
            ))
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-8">
          <span className="flex flex-wrap gap-6 sm:mr-auto">
            {abast === "intervencio" && (
              <ActionButton size="sm" variant="ghost" disabled={desant} onClick={() => void envia({ senseIdentificar: true }, "Intervenció marcada sense identificar")}>
                Sense identificar
              </ActionButton>
            )}
            <ActionButton size="sm" variant="ghost" disabled={desant} onClick={() => void envia({}, "Correcció treta")}>
              Treu la correcció
            </ActionButton>
          </span>
          <ActionButton variant="secondary" onClick={onClose} disabled={desant}>
            Cancel·la
          </ActionButton>
          <ActionButton disabled={!tria} loading={desant} onClick={() => tria && void envia({ codi: tria }, `Orador: ${persones.find((x) => x.codi === tria)?.nom ?? ""}`)}>
            Desa
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
