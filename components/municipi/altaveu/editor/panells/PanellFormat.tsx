"use client";

import { AlertTriangle, Crosshair } from "lucide-react";
import { FORMATS, FORMAT_LIST, enquadreDe, geometriaRetall, type FormatClip, type ModeEnquadre } from "@/lib/altaveu";
import { useEditor } from "../EditorContext";
import { Avis, BotoPetit, Lliscador, Seccio, Segmentat, SelectorColor } from "../controls";
import { setEnquadre } from "../Visor";
import { SelectorFormat } from "../Transport";
import { IconaFormat } from "../../comuns";

/** Panell «Format i enquadrament» (§10). */
export function PanellFormat() {
  const { clip, e, ed, format, vistaFont, setVistaFont, formatsExport, setFormatsExport, potEditar, mobil } = useEditor();
  const enq = enquadreDe(e, format);
  const sw = clip.font?.amplada || 1920;
  const sh = clip.font?.alcada || 1080;
  const r = geometriaRetall(sw, sh, format, enq);
  const F = FORMATS[format];
  const baixa = enq.mode === "retall" && r.w < F.w * 0.5;
  const potMoureX = r.w < sw - 1;
  const potMoureY = r.h < sh - 1;
  const set = (etiqueta: string, canvi: Parameters<typeof setEnquadre>[2], clau?: string) => ed.canvia(etiqueta, (x) => setEnquadre(x, format, canvi), clau);

  const toggleExport = (f: FormatClip) => setFormatsExport(formatsExport.includes(f) ? formatsExport.filter((x) => x !== f) : [...formatsExport, f]);

  return (
    <div>
      <Seccio titol="Format">
        <SelectorFormat gran={mobil} />
        <p className="text-[11px] text-slate-400">
          {F.label} · {F.w}×{F.h} · {F.us}
        </p>
        <fieldset>
          <legend className="text-[11px] font-semibold text-slate-400 mb-6">Variants a exportar</legend>
          <div className="grid grid-cols-2 gap-6">
            {FORMAT_LIST.map((f) => (
              <label key={f} className="flex items-center gap-8 h-[32px] px-8 rounded-small bg-slate-800/60 hover:bg-slate-800 cursor-pointer text-[12px]">
                <input type="checkbox" checked={formatsExport.includes(f)} onChange={() => toggleExport(f)} className="accent-sky-400 w-[14px] h-[14px]" />
                <IconaFormat format={f} className="text-slate-400" />
                <span className="tabular-nums">{f}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-[11px] text-slate-400 leading-snug">Cada format té el seu enquadrament i la posició de les capes. Els subtítols, el text i el tall es comparteixen.</p>
      </Seccio>

      <Seccio titol="Enquadrament">
        <Segmentat<ModeEnquadre>
          label="Mode d'enquadrament"
          value={enq.mode}
          onChange={(m) => potEditar && set("Mode d'enquadrament", { mode: m })}
          opcions={[
            { id: "retall", label: "Retalla", title: "Omple el quadre retallant el vídeo" },
            { id: "difuminat", label: "Difuminat", title: "Vídeo sencer sobre un fons difuminat" },
            { id: "encaixat", label: "Bandes", title: "Vídeo sencer amb bandes de color" },
          ]}
          gran={mobil}
        />
        {enq.mode === "retall" && (
          <>
            <Segmentat<"font" | "resultat">
              label="Vista del visor"
              value={vistaFont ? "font" : "resultat"}
              onChange={(v) => setVistaFont(v === "font")}
              opcions={[
                { id: "resultat", label: "Vista resultat" },
                { id: "font", label: "Vista font" },
              ]}
            />
            <p className="text-[11px] text-slate-400 leading-snug">Arrossega el vídeo al visor per enquadrar qui parla; roda o pinça per fer zoom; doble clic per centrar.</p>
            <Lliscador
              label="Posició horitzontal"
              value={Math.round(enq.cx * 100)}
              min={0}
              max={100}
              onChange={(v) => set("Mou l'enquadrament", { cx: v / 100 }, "enq-x")}
              onCommit={ed.tancaGrup}
              format={(v) => `${v} %`}
              disabled={!potEditar || !potMoureX}
            />
            <Lliscador
              label="Posició vertical"
              value={Math.round(enq.cy * 100)}
              min={0}
              max={100}
              onChange={(v) => set("Mou l'enquadrament", { cy: v / 100 }, "enq-y")}
              onCommit={ed.tancaGrup}
              format={(v) => `${v} %`}
              disabled={!potEditar || !potMoureY}
            />
            <Lliscador
              label="Zoom"
              value={Math.round(enq.zoom * 100)}
              min={100}
              max={300}
              step={5}
              onChange={(v) => set("Zoom de l'enquadrament", { zoom: v / 100 }, "enq-z")}
              onCommit={ed.tancaGrup}
              format={(v) => `${v} %`}
              disabled={!potEditar}
            />
            <div className="flex gap-6">
              <BotoPetit disabled={!potEditar} onClick={() => set("Centra l'enquadrament", { cx: 0.5, cy: 0.5 })} className="flex-1">
                <Crosshair size={12} aria-hidden /> Centra
              </BotoPetit>
              <BotoPetit disabled={!potEditar || enq.zoom === 1} onClick={() => set("Treu el zoom", { zoom: 1 })} className="flex-1">
                Sense zoom
              </BotoPetit>
            </div>
            {baixa && (
              <Avis>
                <span className="inline-flex items-start gap-6">
                  <AlertTriangle size={12} className="mt-2 shrink-0" aria-hidden />
                  Resolució baixa: el retall fa {r.w} px d&apos;ample per a una sortida de {F.w} px. Redueix el zoom o prova «Difuminat».
                </span>
              </Avis>
            )}
          </>
        )}
        {enq.mode === "encaixat" && (
          <SelectorColor label="Color de les bandes" value={enq.fons ?? "#000000"} onChange={(c) => set("Color de les bandes", { fons: c })} extra={["#0F172A"]} />
        )}
        {enq.mode === "difuminat" && <p className="text-[11px] text-slate-400 leading-snug">Útil per a plans oberts amb dues persones: es veu tot el pla sobre el mateix vídeo difuminat.</p>}
      </Seccio>
    </div>
  );
}
