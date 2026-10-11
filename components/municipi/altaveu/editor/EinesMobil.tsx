"use client";

/**
 * Mòbil (docs/altaveu/disseny.md §6): barra d'eines inferior, fulls inferiors
 * NO modals (el visor queda visible i interactiu) amb dos ancoratges (44 i
 * 88 dvh) i barres contextuals de Retalla i Amplia sobre la línia de temps.
 */

import { useRef, useState } from "react";
import { AudioLines, Captions, CloudDownload, Crop, Download, FileText, Heading, PanelBottom, RotateCcw, Scissors, Send, Stamp, Trash2, UnfoldHorizontal, type LucideIcon } from "lucide-react";
import { nouId } from "@/lib/altaveu";
import { ESTUDI } from "../estudi";
import { useEditor, type Eina } from "./EditorContext";
import { PanellEina } from "./Inspector";
import { useAjustTall } from "./useAjustTall";
import { clamp, divideix } from "./util";

export const EINES_MOBIL: Array<{ id: Eina; label: string; icon: LucideIcon; titol: string }> = [
  { id: "retall", label: "Retalla", icon: Scissors, titol: "Retalla" },
  { id: "amplia", label: "Amplia", icon: UnfoldHorizontal, titol: "Amplia el tall" },
  { id: "transcripcio", label: "Text", icon: FileText, titol: "Transcripció" },
  { id: "subtitols", label: "Subtítols", icon: Captions, titol: "Subtítols" },
  { id: "format", label: "Enquadra", icon: Crop, titol: "Format i enquadrament" },
  { id: "retols", label: "Rètol", icon: PanelBottom, titol: "Rètols" },
  { id: "textos", label: "Títol", icon: Heading, titol: "Títol i textos" },
  { id: "marca", label: "Marca", icon: Stamp, titol: "Marca" },
  { id: "audio", label: "Àudio", icon: AudioLines, titol: "Àudio" },
  { id: "publicacio", label: "Publica", icon: Send, titol: "Publicació" },
  { id: "exporta", label: "Exporta", icon: Download, titol: "Exporta" },
];

/** Eines que no obren full: substitueixen la barra per una barra contextual. */
export const EINES_BARRA: Eina[] = ["retall", "amplia"];

export function BarraEines() {
  const { eina, setEina, clip } = useEditor();
  const renders = clip.exportacions.some((x) => x.estat === "PENDENT" || x.estat === "RENDERITZANT");
  return (
    <nav aria-label="Eines" className="shrink-0 bg-slate-900 border-t border-slate-800 pb-[env(safe-area-inset-bottom)]">
      <div className="h-[64px] overflow-x-auto hide-scrollbar flex items-center gap-2 px-6">
        {EINES_MOBIL.map((x) => {
          const on = eina === x.id;
          const Icon = x.icon;
          return (
            <button
              key={x.id}
              type="button"
              aria-pressed={on}
              onClick={() => setEina(on ? null : x.id)}
              className={`relative min-w-[64px] h-[56px] flex flex-col items-center justify-center gap-4 rounded-small active:bg-white/10 ${ESTUDI.focus} ${on ? "text-white" : "text-slate-400"}`}
            >
              <Icon size={20} aria-hidden />
              <span className="text-[10px] font-medium">{x.label}</span>
              {on && <span className="absolute bottom-2 w-[4px] h-[4px] rounded-full bg-sky-400" aria-hidden />}
              {x.id === "exporta" && renders && <span className="absolute top-6 right-14 w-[6px] h-[6px] rounded-full bg-indigo-400 animate-pulse motion-reduce:animate-none" aria-hidden />}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** Full inferior no modal (en flux: el visor s'encongeix però es manté visible). */
export function EinaFull({ eina, lateral }: { eina: Eina; lateral: boolean }) {
  const { setEina } = useEditor();
  const info = EINES_MOBIL.find((x) => x.id === eina);
  const [alt, setAlt] = useState<44 | 88>(eina === "transcripcio" ? 88 : 44);
  const drag = useRef<{ y: number; h: number } | null>(null);
  const [dragH, setDragH] = useState<number | null>(null);

  const onDown = (ev: React.PointerEvent) => {
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    drag.current = { y: ev.clientY, h: alt === 88 ? window.innerHeight * 0.8 - 96 : window.innerHeight * 0.44 };
  };
  const onMove = (ev: React.PointerEvent) => {
    if (!drag.current) return;
    setDragH(clamp(drag.current.h - (ev.clientY - drag.current.y), 80, window.innerHeight * 0.8 - 96));
  };
  const onUp = () => {
    if (!drag.current) return;
    const h = dragH ?? drag.current.h;
    drag.current = null;
    setDragH(null);
    const frac = h / window.innerHeight;
    if (frac < 0.25) setEina(null);
    else setAlt(frac > 0.66 ? 88 : 44);
  };

  if (lateral) {
    return (
      <section role="dialog" aria-modal="false" aria-label={info?.titol} className="w-[320px] shrink-0 h-full flex flex-col bg-slate-900 border-l border-slate-700">
        <div className="h-48 px-16 flex items-center gap-8 shrink-0 border-b border-slate-800">
          <h2 className="flex-1 text-[15px] font-semibold">{info?.titol}</h2>
          <button type="button" onClick={() => setEina(null)} className="h-[40px] px-12 text-[14px] font-semibold text-sky-300">
            Fet
          </button>
        </div>
        <div className={`flex-1 min-h-0 ${eina === "transcripcio" ? "" : "overflow-y-auto overscroll-contain"}`}>
          <PanellEina eina={eina} />
        </div>
      </section>
    );
  }

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-label={info?.titol}
      className="shrink-0 flex flex-col bg-slate-900 rounded-t-[16px] border-t border-slate-700 shadow-[0_-8px_30px_rgba(0,0,0,0.5)] pb-[env(safe-area-inset-bottom)] transition-[height] duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
      style={{ height: dragH ?? (alt === 88 ? "calc(80dvh - 96px)" : "44dvh") }}
    >
      <div className="shrink-0 touch-none cursor-row-resize" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <div className="w-[36px] h-[4px] rounded-full bg-slate-600 mx-auto mt-8" aria-hidden />
        <div className="h-44 px-16 flex items-center gap-8">
          <h2 className="flex-1 text-[15px] font-semibold">{info?.titol}</h2>
          <button
            type="button"
            onPointerDown={(ev) => ev.stopPropagation()}
            onClick={() => setAlt(alt === 44 ? 88 : 44)}
            className="h-[40px] px-8 text-[12px] text-slate-400"
            aria-label={alt === 44 ? "Amplia el full" : "Redueix el full"}
          >
            {alt === 44 ? "Més" : "Menys"}
          </button>
          <button type="button" onPointerDown={(ev) => ev.stopPropagation()} onClick={() => setEina(null)} className="h-[40px] px-12 text-[14px] font-semibold text-sky-300">
            Fet
          </button>
        </div>
      </div>
      <div className={`flex-1 min-h-0 ${eina === "transcripcio" ? "" : "overflow-y-auto overscroll-contain"}`}>
        <PanellEina eina={eina} />
      </div>
    </section>
  );
}

function BotoBarra({ children, onClick, disabled, actiu, className = "" }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; actiu?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`h-[44px] min-w-[64px] px-10 shrink-0 inline-flex items-center justify-center gap-6 rounded-small text-[12px] font-semibold tabular-nums disabled:opacity-40 ${ESTUDI.focus} ${
        actiu ? "bg-amber-400 text-slate-950" : "bg-slate-800 text-slate-100 active:bg-slate-700"
      } ${className}`}
    >
      {children}
    </button>
  );
}

/** Barra contextual de «Retalla»: posar entrada/sortida al capçal, ajust fi, dividir i eliminar. */
export function BarraRetall() {
  const { e, ed, player, setEina, potEditar, seleccio, setSeleccio, avisa } = useEditor();
  const { tall, posaEntrada, posaSortida } = useAjustTall();
  const [extrem, setExtrem] = useState<"entrada" | "sortida">("entrada");
  const trSel = seleccio?.tipus === "tram" ? e.trams.find((x) => x.id === seleccio.id) : null;
  const fi = (d: number) => {
    if (extrem === "entrada") posaEntrada(tall.inici + d, "entrada-fi");
    else posaSortida(tall.fi + d, "sortida-fi");
  };
  return (
    <div className="shrink-0 bg-slate-900 border-t border-slate-800 pb-[env(safe-area-inset-bottom)]">
      <div className="h-[64px] overflow-x-auto hide-scrollbar flex items-center gap-6 px-8" role="toolbar" aria-label="Retalla">
        <BotoBarra
          actiu={extrem === "entrada"}
          disabled={!potEditar}
          onClick={() => {
            setExtrem("entrada");
            posaEntrada(player.getT());
          }}
        >
          [ Entrada aquí
        </BotoBarra>
        <BotoBarra
          actiu={extrem === "sortida"}
          disabled={!potEditar}
          onClick={() => {
            setExtrem("sortida");
            posaSortida(player.getT());
          }}
        >
          Sortida aquí ]
        </BotoBarra>
        <BotoBarra disabled={!potEditar} onClick={() => fi(-0.1)}>
          −0,1 s
        </BotoBarra>
        <BotoBarra disabled={!potEditar} onClick={() => fi(0.1)}>
          +0,1 s
        </BotoBarra>
        <BotoBarra
          disabled={!potEditar}
          onClick={() => {
            const t = player.getT();
            const nous = divideix(e.trams, t);
            if (!nous) return avisa("El capçal ha de ser dins d'un tram");
            ed.canvia("Divideix al capçal", (x) => ({ ...x, trams: divideix(x.trams, t) ?? x.trams }));
            const seg = nous.find((x) => Math.abs(x.inici - t) < 0.01);
            if (seg) setSeleccio({ tipus: "tram", id: seg.id });
          }}
        >
          <Scissors size={16} aria-hidden /> Divideix
        </BotoBarra>
        <BotoBarra
          disabled={!potEditar || !trSel || e.trams.length < 2}
          onClick={() => {
            if (!trSel) return;
            ed.canvia("Elimina el tram", (x) => ({ ...x, trams: x.trams.filter((t) => t.id !== trSel.id) }));
            setSeleccio(null);
          }}
        >
          <Trash2 size={16} aria-hidden /> Elimina tram
        </BotoBarra>
        <button type="button" onClick={() => setEina(null)} className="h-[44px] px-14 shrink-0 text-[14px] font-semibold text-sky-300">
          Fet
        </button>
      </div>
    </div>
  );
}

/** Barra contextual d'«Amplia»: més context abans/després i tornar a l'original. */
export function BarraAmplia() {
  const { clip, ed, setEina, potEditar, material, amplia, ampliant } = useEditor();
  const { desplaca, necessitaAmpliar } = useAjustTall();
  const original = { inici: clip.origenInici, fi: clip.origenFi };
  return (
    <div className="shrink-0 bg-slate-900 border-t border-slate-800 pb-[env(safe-area-inset-bottom)]">
      <div className="h-[64px] overflow-x-auto hide-scrollbar flex items-center gap-6 px-8" role="toolbar" aria-label="Amplia el tall">
        {[-10, -5].map((d) => (
          <BotoBarra key={d} disabled={!potEditar || ampliant} onClick={() => desplaca("entrada", d)}>
            {necessitaAmpliar("entrada", d) && <CloudDownload size={14} aria-hidden />}＋{-d} s abans
          </BotoBarra>
        ))}
        {[5, 10].map((d) => (
          <BotoBarra key={d} disabled={!potEditar || ampliant} onClick={() => desplaca("sortida", d)}>
            {necessitaAmpliar("sortida", d) && <CloudDownload size={14} aria-hidden />}＋{d} s després
          </BotoBarra>
        ))}
        <BotoBarra disabled={!potEditar || ampliant || !clip.font || material.inici <= 0.01} onClick={() => amplia("abans", 30)}>
          <CloudDownload size={14} aria-hidden /> 30 s abans
        </BotoBarra>
        <BotoBarra disabled={!potEditar || ampliant || !clip.font || (clip.duradaPle != null && material.fi >= clip.duradaPle - 0.01)} onClick={() => amplia("despres", 30)}>
          <CloudDownload size={14} aria-hidden /> 30 s després
        </BotoBarra>
        <BotoBarra
          disabled={!potEditar}
          onClick={() =>
            ed.canvia("Torna al tall original", (x) => ({ ...x, trams: [{ id: nouId("t"), inici: clamp(original.inici, material.inici, material.fi), fi: clamp(original.fi, material.inici, material.fi) }] }))
          }
        >
          <RotateCcw size={14} aria-hidden /> Original
        </BotoBarra>
        <button type="button" onClick={() => setEina(null)} className="h-[44px] px-14 shrink-0 text-[14px] font-semibold text-sky-300">
          Fet
        </button>
      </div>
    </div>
  );
}
