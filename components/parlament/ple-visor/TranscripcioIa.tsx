"use client";

/**
 * Transcripció amb IA dels vídeos d'una sessió que el Canal Parlament no ha
 * partit en intervencions (API .../sessions/{id}/transcripcio-ia,
 * lib/parlament-transcripcio-ia.ts): estat per vídeo, botó «Transcriu amb IA»
 * i correcció manual de l'orador atribuït a cada parlant de la diarització.
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { IA_ESTAT_LABEL, esActiu, esEstatIa, nomParlantIa } from "@/lib/parlament-transcripcio-ia-estats";
import { useParlament } from "../ParlamentContext";
import { Meter, StatusBadge, type Tone } from "../ui";

interface EstatSessioIa {
  disponible: boolean;
  motiu: string | null;
  candidats: number;
  persones: Array<{ codi: string; nom: string }>;
  videos: Array<{
    id: string;
    titol: string;
    estat: string;
    progres: number;
    fase: string | null;
    error: string | null;
    audioHores: number | null;
    parlants: Array<{ speaker: string; codi: string | null; nom: string | null; confianca: number; metode: string | null; manual: boolean }>;
  }>;
}

const TO: Record<string, Tone> = { COMPLETAT: "success", ERROR: "danger", CANCELLAT: "neutral" };
const METODE: Record<string, string> = { TEXT: "DSPC", MENCIO: "«té la paraula»", PRESIDENCIA: "presidència", MANUAL: "manual" };

export function TranscripcioIaSessio({ apiBase, sessioId }: { apiBase: string; sessioId: string }) {
  const { can } = useParlament();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [fent, setFent] = useState(false);
  const url = `${apiBase}/sessions/${encodeURIComponent(sessioId)}/transcripcio-ia`;
  const q = useQuery({
    queryKey: ["parlament-transcripcio-ia", url],
    queryFn: async (): Promise<EstatSessioIa> => {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
    refetchInterval: (x) => (x.state.data?.videos.some((v) => esActiu(v.estat)) ? 10_000 : false),
  });
  const d = q.data;
  if (!d || (d.videos.length === 0 && d.candidats === 0)) return null;
  const potTranscriure = can("sincronitzacio", "EDIT") && d.disponible;
  const potCorregir = can("plens", "EDIT") || can("comissions", "EDIT");

  const refresca = () => {
    qc.invalidateQueries({ queryKey: ["parlament-transcripcio-ia", url] });
    qc.invalidateQueries({ queryKey: ["parlament-ple-visor", apiBase, sessioId] });
  };
  async function crida(init: RequestInit, ok: string) {
    setFent(true);
    try {
      const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      success(ok);
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut fer");
    } finally {
      setFent(false);
      refresca();
    }
  }

  return (
    <div className="rounded-medium border border-border bg-surface p-12 space-y-10 text-[13px]">
      <div className="flex flex-wrap items-center gap-8">
        <Sparkles size={15} className="text-text-tertiary" aria-hidden />
        <span className="font-medium text-text-primary">Transcripció amb IA</span>
        <span className="text-[12px] text-text-secondary flex-1 min-w-[200px]">
          {d.candidats > 0
            ? `${d.candidats} vídeo${d.candidats === 1 ? "" : "s"} sense torns del Canal Parlament: es poden transcriure i diaritzar amb WhisperX.`
            : "Torns obtinguts transcrivint l'àudio amb WhisperX; els oradors s'identifiquen amb el DSPC i les mencions «té la paraula»."}
          {!d.disponible && d.motiu ? ` (${d.motiu})` : ""}
        </span>
        {potTranscriure && d.candidats > 0 && (
          <Button size="sm" loading={fent} onClick={() => crida({ method: "POST", body: JSON.stringify({ accio: "transcriu" }) }, "Transcripció amb IA encuada")}>
            Transcriu amb IA
          </Button>
        )}
      </div>
      {d.videos.map((v) => (
        <div key={v.id} className="space-y-6 border-t border-border pt-8">
          <div className="flex flex-wrap items-center gap-8">
            <span className="text-text-primary truncate flex-1 min-w-0">{v.titol}</span>
            {v.audioHores !== null && <span className="text-[12px] text-text-tertiary tabular-nums">{v.audioHores} h</span>}
            <StatusBadge tone={TO[v.estat] ?? "progress"} dot={esActiu(v.estat)}>{esEstatIa(v.estat) ? IA_ESTAT_LABEL[v.estat] : v.estat}</StatusBadge>
            {potTranscriure && esActiu(v.estat) && (
              <Button size="sm" variant="ghost" disabled={fent} onClick={() => crida({ method: "POST", body: JSON.stringify({ accio: "cancella", transcripcioId: v.id }) }, "Cancel·lada")}>Cancel·la</Button>
            )}
            {potTranscriure && (v.estat === "COMPLETAT" || v.estat === "ERROR") && (
              <Button size="sm" variant="ghost" disabled={fent} onClick={() => crida({ method: "POST", body: JSON.stringify({ accio: "transcriu", forca: true }) }, "Es tornarà a transcriure")}>Torna a transcriure</Button>
            )}
          </div>
          {esActiu(v.estat) && (
            <div className="space-y-4">
              <Meter value={v.progres} label={`Progrés de la transcripció de ${v.titol}`} />
              {v.fase && <p className="text-[12px] text-text-secondary">{v.fase}</p>}
            </div>
          )}
          {v.estat === "ERROR" && v.error && <p className="text-[12px] text-red-700">{v.error}</p>}
          {v.parlants.length > 0 && (
            <details>
              <summary className="cursor-pointer text-[12px] text-text-secondary">Oradors identificats ({v.parlants.filter((p) => p.nom).length}/{v.parlants.length})</summary>
              <ul className="mt-6 space-y-4">
                {v.parlants.map((p) => (
                  <li key={p.speaker} className="flex flex-wrap items-center gap-8 text-[12px]">
                    <span className="w-[80px] text-text-tertiary">{nomParlantIa(p.speaker)}</span>
                    {potCorregir ? (
                      <select
                        aria-label={`Orador de ${nomParlantIa(p.speaker)}`}
                        className="border border-border rounded-small bg-surface px-6 py-3 max-w-[260px]"
                        value={p.manual ? p.codi ?? "" : ""}
                        disabled={fent}
                        onChange={(e) =>
                          crida({ method: "PATCH", body: JSON.stringify({ transcripcioId: v.id, speaker: p.speaker, codi: e.target.value || null }) }, "Orador corregit")
                        }
                      >
                        <option value="">{p.manual ? "Treu la correcció" : p.nom ? `Automàtic: ${p.nom}` : "Sense identificar"}</option>
                        {d.persones.map((x) => <option key={x.codi} value={x.codi}>{x.nom}</option>)}
                      </select>
                    ) : (
                      <span className="text-text-primary">{p.nom ?? "Sense identificar"}</span>
                    )}
                    {p.nom && <span className="text-text-tertiary">{p.metode ? METODE[p.metode] ?? p.metode : ""} · {Math.round(p.confianca * 100)}%</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      ))}
    </div>
  );
}
