"use client";

import { AudioLines, Captions, Crop, Download, FileText, Heading, PanelBottom, PanelRightClose, Scissors, Send, Stamp, type LucideIcon } from "lucide-react";
import { ESTUDI } from "../estudi";
import { useEditor, type Eina } from "./EditorContext";
import { TranscripcioSync } from "./TranscripcioSync";
import { PanellRetall } from "./panells/PanellRetall";
import { PanellFormat } from "./panells/PanellFormat";
import { PanellSubtitols } from "./panells/PanellSubtitols";
import { PanellRetols, PanellTextos } from "./panells/PanellGrafics";
import { PanellAudio, PanellMarca, PanellPublicacio } from "./panells/PanellAltres";
import { PanellExporta } from "./panells/PanellExporta";

export interface EinaInfo {
  id: Eina;
  label: string;
  curt: string;
  icon: LucideIcon;
}

/** Eines de l'inspector (escriptori), en l'ordre de les dreceres 1…9. */
export const EINES_INSPECTOR: EinaInfo[] = [
  { id: "retall", label: "Retall", curt: "Retall", icon: Scissors },
  { id: "format", label: "Format i enquadrament", curt: "Format", icon: Crop },
  { id: "subtitols", label: "Subtítols", curt: "Subtítols", icon: Captions },
  { id: "retols", label: "Rètols", curt: "Rètols", icon: PanelBottom },
  { id: "textos", label: "Títol i textos", curt: "Títol", icon: Heading },
  { id: "marca", label: "Marca i barra de progrés", curt: "Marca", icon: Stamp },
  { id: "audio", label: "Àudio", curt: "Àudio", icon: AudioLines },
  { id: "publicacio", label: "Publicació", curt: "Publica", icon: Send },
  { id: "exporta", label: "Exporta", curt: "Exporta", icon: Download },
];

export const EINA_TRANSCRIPCIO: EinaInfo = { id: "transcripcio", label: "Transcripció", curt: "Text", icon: FileText };

export function PanellEina({ eina }: { eina: Eina }) {
  switch (eina) {
    case "transcripcio":
      return <TranscripcioSync />;
    case "retall":
    case "amplia":
      return <PanellRetall />;
    case "format":
      return <PanellFormat />;
    case "subtitols":
      return <PanellSubtitols />;
    case "retols":
      return <PanellRetols />;
    case "textos":
      return <PanellTextos />;
    case "marca":
      return <PanellMarca />;
    case "audio":
      return <PanellAudio />;
    case "publicacio":
      return <PanellPublicacio />;
    case "exporta":
      return <PanellExporta />;
  }
}

/** Inspector d'escriptori: rail vertical + panell. */
export function Inspector({ ambTranscripcio, plegat, onPlega }: { ambTranscripcio: boolean; plegat: boolean; onPlega: () => void }) {
  const { eina, setEina, clip } = useEditor();
  const eines = ambTranscripcio ? [EINA_TRANSCRIPCIO, ...EINES_INSPECTOR] : EINES_INSPECTOR;
  const actiu = eina && eines.some((x) => x.id === eina) ? eina : "retall";
  const info = eines.find((x) => x.id === actiu) ?? EINES_INSPECTOR[0];
  const renders = clip.exportacions.filter((x) => x.estat === "PENDENT" || x.estat === "RENDERITZANT").length;

  return (
    <aside className="h-full min-h-0 flex border-l border-slate-800 bg-slate-900" aria-label="Inspector">
      <div role="tablist" aria-orientation="vertical" aria-label="Eines" className="w-[48px] shrink-0 border-r border-slate-800 flex flex-col items-center gap-4 py-8">
        {eines.map((x, i) => {
          const on = !plegat && x.id === actiu;
          const n = ambTranscripcio ? i : i + 1;
          const Icon = x.icon;
          return (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="panell-inspector"
              title={`${x.label}${n >= 1 && n <= 9 ? ` (${n})` : ""}`}
              aria-label={x.label}
              onClick={() => {
                setEina(x.id);
                if (plegat) onPlega();
              }}
              className={`relative w-[36px] h-[36px] rounded-small flex items-center justify-center transition-colors ${ESTUDI.focus} ${on ? "bg-white/10 text-white" : "text-slate-400 hover:text-white hover:bg-white/10"} ${x.id === "exporta" ? "mt-auto" : ""}`}
            >
              {on && <span className="absolute left-[-6px] w-[2px] h-[20px] rounded-full bg-sky-400" aria-hidden />}
              <Icon size={16} aria-hidden />
              {x.id === "exporta" && renders > 0 && <span className="absolute top-4 right-4 w-[6px] h-[6px] rounded-full bg-indigo-400 animate-pulse motion-reduce:animate-none" aria-hidden />}
            </button>
          );
        })}
      </div>
      {!plegat && (
        <div id="panell-inspector" role="tabpanel" aria-label={info.label} className="flex-1 min-w-0 flex flex-col">
          {actiu !== "transcripcio" && (
            <div className="h-[40px] shrink-0 px-16 flex items-center gap-8 border-b border-slate-800">
              <h2 className={`flex-1 ${ESTUDI.seccio}`}>{info.label}</h2>
              <button type="button" onClick={onPlega} aria-label="Plega l'inspector" title="Plega l'inspector (Ctrl+])" className={`${ESTUDI.icona} w-[28px] h-[28px]`}>
                <PanelRightClose size={14} aria-hidden />
              </button>
            </div>
          )}
          <div className={`flex-1 min-h-0 ${actiu === "transcripcio" ? "" : "overflow-y-auto overscroll-contain pb-24"}`}>
            <PanellEina eina={actiu} />
          </div>
        </div>
      )}
    </aside>
  );
}
