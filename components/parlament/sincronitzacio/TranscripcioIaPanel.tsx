"use client";

/**
 * Transcripció amb IA dels vídeos sense torns del Canal Parlament — resum i
 * acció en bloc (API .../transcripcio-ia, lib/parlament-transcripcio-ia.ts).
 * La font horària «transcripcio-ia» ja n'encua alguns sols; «Transcriu en bloc»
 * n'encua més (sempre dins del límit d'hores d'àudio diàries).
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { SectionCard, StatGrid, StatTile } from "../ui";

interface ResumIaDTO {
  disponible: boolean;
  motiu: string | null;
  candidats: number;
  maxHoresDia: number;
  auto: boolean;
  resum: { pendents: number; enCurs: number; fets: number; errors: number; horesAudio: number; horesUltimes24h: number };
}

export function TranscripcioIaPanel({ apiBase, potExecutar }: { apiBase: string; potExecutar: boolean }) {
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [fent, setFent] = useState(false);
  const url = `${apiBase}/transcripcio-ia`;
  const q = useQuery({
    queryKey: ["parlament-transcripcio-ia-resum", url],
    queryFn: async (): Promise<ResumIaDTO> => {
      const r = await fetch(url, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
    refetchInterval: (x) => (x.state.data && x.state.data.resum.pendents + x.state.data.resum.enCurs > 0 ? 15_000 : false),
  });
  const d = q.data;
  if (!d) return null;

  async function lot() {
    setFent(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
      success(j.encuats ? `${j.encuats} vídeos encuats per transcriure (queden ${j.restantHores} h d'àudio avui)` : "Cap vídeo encuat: límit diari d'hores o cap candidat");
    } catch (e) {
      error(e instanceof Error ? e.message : "No s'ha pogut fer");
    } finally {
      setFent(false);
      qc.invalidateQueries({ queryKey: ["parlament-transcripcio-ia-resum", url] });
    }
  }

  return (
    <SectionCard
      title="Transcripció amb IA dels vídeos"
      icon={<Sparkles size={15} />}
      description={`Vídeos del Ple i de les comissions que el Canal Parlament no parteix en intervencions: WhisperX (RunPod) en treu el text i els oradors. Límit: ${d.maxHoresDia} h d'àudio cada 24 h${d.auto ? "" : " · selecció automàtica desactivada"}.`}
      actions={
        potExecutar && d.disponible ? (
          <Button size="sm" loading={fent} disabled={d.candidats === 0} onClick={lot}>
            Transcriu en bloc ({d.candidats})
          </Button>
        ) : undefined
      }
    >
      {!d.disponible && d.motiu && <p className="text-[12px] text-amber-700 mb-10">{d.motiu}</p>}
      <StatGrid cols={5}>
        <StatTile label="Candidats" value={d.candidats} />
        <StatTile label="A la cua" value={d.resum.pendents} />
        <StatTile label="En curs" value={d.resum.enCurs} />
        <StatTile label="Fets" value={d.resum.fets} detail={`${d.resum.horesAudio} h d'àudio`} />
        <StatTile label="Errors" value={d.resum.errors} detail={`${d.resum.horesUltimes24h} h les darreres 24 h`} />
      </StatGrid>
    </SectionCard>
  );
}
