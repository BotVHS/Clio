"use client";

/**
 * Pestanya «Reunió»: adjuntar l'àudio (pujada per parts) i l'acta o les notes;
 * amb l'àudio pujat, el botó «Transcriu»; durant i després de la transcripció,
 * el visor de la reunió (ReunioVisor, el mateix aspecte que el del ple).
 */

import { useState } from "react";
import { AudioLines, FileAudio, RotateCcw, Trash2 } from "lucide-react";
import { ActionButton, IconButton } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { Confirmacio } from "@/components/municipi/preparacio/ui";
import { useToast } from "@/components/ui/Toast";
import type { FitxerAudio, ReunioDetall } from "@/lib/municipi-reunions";
import { ReunioVisor } from "./visor/ReunioVisor";
import { PujadaAudio } from "./PujadaAudio";
import { RecursosPanel } from "./RecursosPanel";
import { errorText, useAudioMutacions } from "./useReunions";
import { duradaText } from "./ui";

function mida(b: number) {
  return `${(b / 1024 / 1024).toLocaleString("ca-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
}

export function ReunioVista({
  r,
  slug,
  potEditar,
  tInicial,
  onCanvi,
  onTranscriu,
}: {
  r: ReunioDetall;
  slug: string;
  potEditar: boolean;
  tInicial: number | null;
  onCanvi: () => void;
  onTranscriu: () => void;
}) {
  const toast = useToast();
  const g = r.gravacio;
  const senseAudio = !g || g.estat === "SENSE_AUDIO" || (g.estat === "PUJAT" && g.fitxers.length === 0);

  const completat = () => {
    toast.success("Àudio pujat. Ja el pots transcriure.", { action: { label: "Transcriu", onClick: onTranscriu } });
    onCanvi();
    onTranscriu();
  };

  if (senseAudio) {
    return (
      <div className="grid gap-16 lg:grid-cols-2 items-start">
        <Seccio id="reunio-audio" titol="Àudio de la reunió" icon={<AudioLines size={14} />} subtitol="Clio el transcriurà separant les veus, com als plens.">
          {potEditar ? (
            <PujadaAudio reunioId={r.id} onCompletat={completat} />
          ) : (
            <p className="text-[12px] text-text-secondary">Encara no s&apos;hi ha pujat cap àudio.</p>
          )}
        </Seccio>
        <RecursosPanel r={r} potEditar={potEditar} mode="resultat" />
      </div>
    );
  }

  if (g.estat === "PUJAT") {
    return (
      <div className="grid gap-16 lg:grid-cols-2 items-start">
        <Seccio id="reunio-audio" titol="Àudio de la reunió" icon={<AudioLines size={14} />} n={g.fitxers.length} subtitol="L'àudio és a punt. Transcriu-lo per veure qui diu què.">
          <div className="space-y-14">
            <LlistaFitxers r={r} fitxers={g.fitxers} potEditar={potEditar} />
            {potEditar && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-8 rounded-small border border-brand/20 bg-brand-light/50 px-12 py-10">
                <p className="flex-1 text-[12px] text-text-primary">
                  {g.duradaSegons ? `${duradaText(g.duradaSegons)} d'àudio` : "Àudio pujat"}
                  {g.audioMida ? ` · ${mida(g.audioMida)}` : ""}
                </p>
                <ActionButton onClick={onTranscriu} className="w-full sm:w-auto">
                  <AudioLines size={14} aria-hidden /> Transcriu
                </ActionButton>
              </div>
            )}
            {potEditar && <PujadaAudio reunioId={r.id} onCompletat={() => onCanvi()} jaHiHaAudio compacte />}
          </div>
        </Seccio>
        <RecursosPanel r={r} potEditar={potEditar} mode="resultat" />
      </div>
    );
  }

  return (
    <div className="space-y-16">
      {potEditar && (g.estat === "COMPLETAT" || g.estat === "ERROR" || g.estat === "CANCELLAT") && g.fitxers.some((f) => f.disponible) && (
        <div className="flex justify-end">
          <ActionButton variant="secondary" size="bar" onClick={onTranscriu}>
            <RotateCcw size={13} aria-hidden /> Torna a transcriure
          </ActionButton>
        </div>
      )}
      <ReunioVisor
        slug={slug}
        reunioId={r.id}
        gravacio={g}
        participants={r.participants}
        grups={r.grupsParlants}
        potEditar={potEditar}
        onCanvi={onCanvi}
        tInicial={tInicial}
        dataReunio={r.dataInici}
        titol={r.titol}
      />
      <RecursosPanel r={r} potEditar={potEditar} mode="resultat" />
    </div>
  );
}

function LlistaFitxers({ r, fitxers, potEditar }: { r: ReunioDetall; fitxers: FitxerAudio[]; potEditar: boolean }) {
  const toast = useToast();
  const { eliminaFitxer, mouFitxer } = useAudioMutacions(r.id);
  const [treu, setTreu] = useState<FitxerAudio | null>(null);
  const ordenats = [...fitxers].sort((a, b) => a.ordre - b.ordre);
  return (
    <>
      <ol className="divide-y divide-border rounded-small border border-border">
        {ordenats.map((f, i) => (
          <li key={f.id} className="flex items-center gap-8 px-10 py-8 min-h-[48px]">
            <span className="w-[18px] text-[11px] font-bold text-text-tertiary tabular-nums text-right" aria-hidden>
              {i + 1}
            </span>
            <FileAudio size={14} className="text-text-tertiary shrink-0" aria-hidden />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-text-primary truncate">{f.nom}</p>
              <p className="text-[11px] text-text-secondary">
                {[f.duradaSegons ? duradaText(f.duradaSegons) : null, mida(f.mida), f.teVideo ? "vídeo (se n'extreu l'àudio)" : null, f.disponible ? null : "no disponible"].filter(Boolean).join(" · ")}
              </p>
            </div>
            {potEditar && ordenats.length > 1 && (
              <ActionButton
                size="sm"
                variant="ghost"
                disabled={i === 0 || mouFitxer.isPending}
                onClick={() => mouFitxer.mutate({ fid: f.id, ordre: i - 1 }, { onError: (e) => toast.error(errorText(e)) })}
                aria-label={`Avança ${f.nom} en l'ordre`}
              >
                Amunt
              </ActionButton>
            )}
            {potEditar && (
              <IconButton label={`Elimina ${f.nom}`} tone="danger" size={32} onClick={() => setTreu(f)}>
                <Trash2 size={14} />
              </IconButton>
            )}
          </li>
        ))}
      </ol>
      <Confirmacio
        open={!!treu}
        onClose={() => setTreu(null)}
        titol="Eliminar el fitxer d'àudio?"
        text={<>S&apos;esborrarà «{treu?.nom}». Si en tens una còpia, el podràs tornar a pujar.</>}
        accio="Elimina'l"
        loading={eliminaFitxer.isPending}
        onConfirm={() =>
          treu &&
          eliminaFitxer.mutate(treu.id, {
            onSuccess: () => {
              setTreu(null);
              toast.success("Fitxer eliminat");
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </>
  );
}
