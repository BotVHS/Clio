"use client";

/**
 * Disposició mòbil (< 1024 px, v2-pla.md §11.2): barra superior, visor amb ◆
 * flotant i gestos de dos dits, transport compacte, línia de temps amb capçal
 * fix i barra inferior contextual (sense selecció / amb un clip) que obre
 * fulls inferiors.
 */

import { useState } from "react";
import {
  Check,
  Link2,
  AudioLines,
  Captions,
  Copy,
  Diamond,
  Gauge,
  Layers,
  Mic,
  Music,
  Plus,
  RectangleVertical,
  Redo2,
  Scissors,
  SlidersHorizontal,
  Smile,
  Sparkles,
  SquareDashed,
  Trash2,
  Type,
  Undo2,
  Volume2,
  WandSparkles,
  type LucideIcon,
} from "lucide-react";
import { FORMAT_LIST } from "@/lib/altaveu/base";
import { trobaClip, type ClipAudio, type ClipVideo } from "@/lib/altaveu/edicio";
import { teKeyframe } from "@/lib/altaveu/accions-edicio";
import { useEditor, useTemps } from "../EditorContext";
import { useOperacions } from "../operacions";
import { GaleriaEfectes, GaleriaGrafics, GaleriaTransicions } from "../galeria/Galeria";
import { PanellAnimacio, PanellAudio, PanellClip, PanellEfectes, PanellMascares, PanellRetol, PanellText, PanellTransicio } from "../inspector/PanellsClip";
import { PanellProjecte, PanellSubtitols } from "../inspector/PanellsProjecte";
import { PuntMitjans } from "../PuntMitjans";
import { Transport } from "../visor/Transport";
import { SelectorFormat, SelectorQualitat, Visor } from "../visor/Visor";
import { FOCUS } from "../ui";
import { FullInferior } from "./FullInferior";
import { TimelineMobil } from "./TimelineMobil";
import { MenuClipMobil } from "./MenuClipMobil";
import { enllacaSeleccionats } from "../muntatge/accions";

type Full =
  | "mitjans"
  | "superposicio"
  | "audio"
  | "text"
  | "efectes"
  | "transicions"
  | "format"
  | "subtitols"
  | "clip"
  | "volum"
  | "efectes-clip"
  | "animacio"
  | "mascara"
  | "transicio"
  | "edita"
  | "menu";

function Eina({ icona: Icona, nom, onClick, actiu, perill }: { icona: LucideIcon; nom: string; onClick: () => void; actiu?: boolean; perill?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`shrink-0 w-[64px] h-[56px] flex flex-col items-center justify-center gap-4 ${FOCUS} ${actiu ? "text-accent" : perill ? "text-studio-text-2 active:text-danger" : "text-studio-text-2 active:text-studio-text"}`}
    >
      <Icona size={20} strokeWidth={1.75} aria-hidden />
      <span className="text-[10px] leading-none">{nom}</span>
    </button>
  );
}

export function EditorMobil({ capcalera }: { capcalera: React.ReactNode }) {
  const c = useEditor();
  const { e, seleccio, rep, ed, editable, obreGravacio } = c;
  const ops = useOperacions();
  const [full, setFull] = useState<Full | null>(null);
  const [menuClip, setMenuClip] = useState<string | null>(null);
  const [multi, setMulti] = useState(false);
  const t = useTemps(rep, 10);
  const f = seleccio.length === 1 ? trobaClip(e, seleccio[0]) : null;
  const clip = f?.clip ?? null;
  const kfAqui = clip ? Object.keys(clip.keyframes ?? {}).some((p) => teKeyframe(clip, p, t - clip.inici)) : false;

  const contingut = (): { titol: string; cos: React.ReactNode } | null => {
    switch (full) {
      case "mitjans":
        return { titol: "Mitjans", cos: <PuntMitjans /> };
      case "superposicio":
        return { titol: "Superposició", cos: <PuntMitjans superposicio /> };
      case "audio":
        return {
          titol: "Àudio",
          cos: (
            <div>
              <button type="button" onClick={() => { setFull(null); obreGravacio(null); }} className={`w-full h-48 px-12 flex items-center gap-12 text-[15px] text-studio-text border-b border-studio-line ${FOCUS}`}>
                <Mic size={20} aria-hidden /> Grava veu en off
              </button>
              <PuntMitjans />
            </div>
          ),
        };
      case "text":
        return { titol: "Text i adhesius", cos: <GaleriaGrafics /> };
      case "efectes":
      case "efectes-clip":
        return {
          titol: "Efectes",
          cos: (
            <>
              <GaleriaEfectes />
              {clip && <PanellEfectes clip={clip} />}
            </>
          ),
        };
      case "transicions":
        return { titol: "Transicions", cos: <GaleriaTransicions /> };
      case "transicio":
        return {
          titol: "Transició",
          cos: (
            <>
              {c.transicioSel && <PanellTransicio id={c.transicioSel} />}
              <GaleriaTransicions />
            </>
          ),
        };
      case "format":
        return {
          titol: "Format",
          cos: (
            <>
              <div className="px-12 py-8 flex gap-8">
                {FORMAT_LIST.map((fm) => (
                  <button key={fm} type="button" onClick={() => c.setFormat(fm)} className={`h-40 px-12 rounded-[4px] font-mono text-[13px] border ${FOCUS} ${c.format === fm ? "border-accent text-studio-text" : "border-studio-line-strong text-studio-text-2"}`}>
                    {fm}
                  </button>
                ))}
              </div>
              <PanellProjecte />
            </>
          ),
        };
      case "subtitols":
        return { titol: "Subtítols", cos: <PanellSubtitols /> };
      case "clip":
        return clip ? { titol: "Ajustos", cos: clip.tipus === "text" ? <PanellText clip={clip} /> : clip.tipus === "retol" ? <PanellRetol clip={clip} /> : <PanellClip clip={clip} /> } : null;
      case "volum":
        return clip && (clip.tipus === "video" || clip.tipus === "audio") ? { titol: "Volum", cos: <PanellAudio clip={clip as ClipVideo | ClipAudio} /> } : null;
      case "animacio":
        return clip ? { titol: "Animació", cos: <PanellAnimacio clip={clip} /> } : null;
      case "mascara":
        return clip ? { titol: "Màscara", cos: <PanellMascares clip={clip} /> } : null;
      case "menu": {
        const mc = menuClip ? trobaClip(e, menuClip)?.clip : null;
        return mc
          ? {
              titol: seleccio.length > 1 ? `${seleccio.length} clips seleccionats` : "Opcions del clip",
              cos: (
                <MenuClipMobil
                  clipId={mc.id}
                  onTanca={() => setFull(null)}
                  onObre={(p) => {
                    if (seleccio.length !== 1) c.selecciona([mc.id]);
                    setFull(p);
                  }}
                  onMulti={() => setMulti(true)}
                />
              ),
            }
          : null;
      }
      default:
        return null;
    }
  };
  const obert = contingut();

  return (
    <div className="flex flex-col h-full">
      {capcalera}
      <Visor mobil>
        <div className="absolute top-8 left-8 z-10">
          <SelectorQualitat compacte />
        </div>
        {clip && editable && (
          <button
            type="button"
            onClick={() => ops.keyframesAlCapcal()}
            aria-label={kfAqui ? "Treu els fotogrames clau del capçal" : "Afegeix un fotograma clau al capçal"}
            aria-pressed={kfAqui}
            className={`absolute top-8 right-8 w-40 h-40 rounded-[4px] bg-studio-1/90 border border-studio-line-strong flex items-center justify-center ${kfAqui ? "text-accent" : "text-studio-text"} ${FOCUS}`}
          >
            <Diamond size={16} className={kfAqui ? "fill-current" : undefined} aria-hidden />
          </button>
        )}
      </Visor>
      <div className="flex items-center bg-studio-1">
        <div className="flex-1 min-w-0">
          <Transport compacte />
        </div>
        <div className="flex items-center pr-4 border-t border-studio-line h-44">
          <button type="button" aria-label="Desfés" disabled={!ed.potDesfer} onClick={() => ed.desfes()} className={`w-40 h-40 flex items-center justify-center text-studio-text-2 disabled:opacity-30 ${FOCUS}`}>
            <Undo2 size={18} aria-hidden />
          </button>
          <button type="button" aria-label="Refés" disabled={!ed.potRefer} onClick={() => ed.refes()} className={`w-40 h-40 flex items-center justify-center text-studio-text-2 disabled:opacity-30 ${FOCUS}`}>
            <Redo2 size={18} aria-hidden />
          </button>
          <SelectorFormat compacte />
        </div>
      </div>
      {/* El full inferior ocupa el lloc de la línia de temps: el visor continua visible */}
      {obert ? (
        <FullInferior titol={obert.titol} onTanca={() => setFull(null)}>
          {obert.cos}
        </FullInferior>
      ) : (
      <>
      <TimelineMobil
        onAfegeix={() => setFull("mitjans")}
        onTransicio={() => setFull("transicio")}
        multi={multi}
        onMenu={(id) => {
          setMenuClip(id);
          setFull("menu");
        }}
      />
      <nav aria-label={multi ? "Selecció múltiple" : clip ? "Accions del clip" : "Afegeix"} className="h-[56px] flex overflow-x-auto hide-scrollbar bg-studio-2 border-t border-studio-line shrink-0">
        {multi ? (
          <>
            <span className="shrink-0 px-12 flex items-center text-[12px] text-studio-text-2" aria-live="polite">
              {seleccio.length} seleccionat{seleccio.length === 1 ? "" : "s"}
            </span>
            <Eina icona={Copy} nom="Duplica" onClick={() => ops.duplica()} />
            <Eina icona={Link2} nom="Enllaça" onClick={() => enllacaSeleccionats(c)} />
            <Eina icona={Trash2} nom="Elimina" perill onClick={() => ops.elimina()} />
            <Eina icona={Check} nom="Fet" actiu onClick={() => setMulti(false)} />
          </>
        ) : !clip ? (
          <>
            <Eina icona={Plus} nom="Mitjans" onClick={() => setFull("mitjans")} />
            <Eina icona={Music} nom="Àudio" onClick={() => setFull("audio")} />
            <Eina icona={Type} nom="Text" onClick={() => setFull("text")} />
            <Eina icona={Smile} nom="Adhesius" onClick={() => setFull("text")} />
            <Eina icona={Sparkles} nom="Efectes" onClick={() => setFull("efectes")} />
            <Eina icona={Layers} nom="Superposició" onClick={() => setFull("superposicio")} />
            <Eina icona={RectangleVertical} nom="Format" onClick={() => setFull("format")} />
            <Eina icona={Captions} nom="Subtítols" onClick={() => setFull("subtitols")} />
          </>
        ) : (
          <>
            <Eina icona={Scissors} nom="Divideix" onClick={() => ops.divideix()} />
            {(clip.tipus === "video" || clip.tipus === "audio") && <Eina icona={Gauge} nom="Velocitat" onClick={() => setFull("clip")} />}
            {(clip.tipus === "video" || clip.tipus === "audio") && <Eina icona={Volume2} nom="Volum" onClick={() => setFull("volum")} />}
            {"efectes" in clip && <Eina icona={Sparkles} nom="Efectes" onClick={() => setFull("efectes-clip")} />}
            {(clip.tipus === "text" || clip.tipus === "adhesiu" || ((clip.tipus === "video" || clip.tipus === "imatge") && !(f?.pista.tipus === "video" && f.pista.principal))) && (
              <Eina icona={WandSparkles} nom="Animació" onClick={() => setFull("animacio")} />
            )}
            <Eina icona={SlidersHorizontal} nom="Ajustos" onClick={() => setFull("clip")} />
            {"mascares" in clip && <Eina icona={SquareDashed} nom="Màscara" onClick={() => setFull("mascara")} />}
            {clip.tipus === "audio" && <Eina icona={AudioLines} nom="Veu" onClick={() => obreGravacio(f?.pista.id ?? null)} />}
            <Eina icona={Copy} nom="Duplica" onClick={() => ops.duplica()} />
            <Eina icona={Trash2} nom="Elimina" perill onClick={() => ops.elimina()} />
          </>
        )}
      </nav>
      </>
      )}
    </div>
  );
}
