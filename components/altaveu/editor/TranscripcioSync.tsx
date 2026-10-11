"use client";

/**
 * Transcripció sincronitzada del recurs del clip actiu (selecció o pista
 * principal al capçal): el diferencial d'Altaveu per tallar per text.
 *   - dins del tall, text normal; fora, apagat; paraula actual subratllada;
 *   - clic a una paraula: capçal; Maj+clic: selecció d'un rang de paraules;
 *   - amb un rang: «Entrada», «Sortida» (retall del clip) o «Afegeix» (clip nou al final).
 */

import { useMemo, useRef, useState } from "react";
import { Search, Waves } from "lucide-react";
import { clipDeRecurs, insereixClip, retallaClip } from "@/lib/altaveu/accions-edicio";
import { nomParlant, paraulesProporcionals } from "@/lib/altaveu/base";
import { pistaPrincipal, trobaClip, type ClipAudio, type ClipVideo } from "@/lib/altaveu/edicio";
import { fiClip, tLiniaDe } from "@/lib/altaveu/temps";
import { useEditor, useTemps } from "./EditorContext";
import { formatOrigen } from "./format";
import { BotoText, FOCUS } from "./ui";

interface Paraula {
  t: string;
  inici: number;
  fi: number;
}

export function TranscripcioSync() {
  const { e, ed, projecte, rep, seleccio, recursos, limits, selecciona, editable } = useEditor();
  const t = useTemps(rep, 12);
  const [cerca, setCerca] = useState("");
  const [rang, setRang] = useState<{ a: number; b: number } | null>(null);
  const ancora = useRef<number | null>(null);

  // Clip de referència: el seleccionat (si és de mitjà) o el de la principal al capçal
  const clip = useMemo((): ClipVideo | ClipAudio | null => {
    const sel = seleccio.length === 1 ? trobaClip(e, seleccio[0])?.clip : null;
    if (sel && (sel.tipus === "video" || sel.tipus === "audio") && sel.recursId) return sel;
    const p = pistaPrincipal(e);
    const c = p?.clips.find((x) => t >= x.inici && t < fiClip(x));
    return c && c.tipus === "video" && c.recursId ? c : null;
  }, [e, seleccio, t]);
  const trans = clip?.recursId ? projecte.transcripcions?.[clip.recursId] : undefined;
  const recurs = clip?.recursId ? recursos.get(clip.recursId) : undefined;

  const segments = useMemo(
    () =>
      (trans?.segments ?? []).map((s) => ({
        ...s,
        paraules: (s.paraules?.length ? s.paraules.map(([i, f, w]) => ({ t: w, inici: i, fi: f })) : paraulesProporcionals(s.start, s.end, s.text)) as Paraula[],
      })),
    [trans],
  );
  const totes = useMemo(() => segments.flatMap((s) => s.paraules), [segments]);
  const tRec = clip && t >= clip.inici && t < fiClip(clip) ? clip.entrada + (t - clip.inici) * clip.velocitat : null;

  if (!clip || !trans) {
    return <p className="px-10 py-12 text-[12px] text-studio-text-3">{clip ? "Aquest mitjà no té transcripció." : "Selecciona un clip d'un ple per veure'n la transcripció."}</p>;
  }

  const q = cerca.trim().toLowerCase();
  const idxGlobal = new Map<Paraula, number>();
  totes.forEach((w, i) => idxGlobal.set(w, i));
  const sel = rang ? { a: Math.min(rang.a, rang.b), b: Math.max(rang.a, rang.b) } : null;

  const retalla = (costat: "inici" | "fi") => {
    if (!sel) return;
    const w = costat === "inici" ? totes[sel.a] : totes[sel.b];
    const tLinia = tLiniaDe(clip, costat === "inici" ? w.inici - 0.05 : w.fi + 0.1);
    ed.canvia(costat === "inici" ? "Entrada a la paraula" : "Sortida a la paraula", (x) => retallaClip(x, clip.id, costat, tLinia, { limits }));
    setRang(null);
  };
  const afegeix = () => {
    if (!sel || !recurs) return;
    const nou = clipDeRecurs(
      { id: recurs.id, tipus: recurs.tipus, durada: recurs.durada, origenInici: recurs.origenInici, origenFi: recurs.origenFi, fitxerOffset: recurs.fitxerOffset, nom: recurs.nom },
      { principal: true, entrada: totes[sel.a].inici - 0.15, sortida: totes[sel.b].fi + 0.15 },
    );
    ed.canvia("Afegeix el fragment", (x) => insereixClip(x, nou, { pistaId: pistaPrincipal(x)?.id ?? null, t: Infinity }));
    selecciona([nou.id]);
    setRang(null);
  };

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="h-28 px-10 flex items-center gap-6 border-b border-studio-line shrink-0">
        <span className="text-[12px] text-studio-text-2 truncate flex-1" title={recurs?.nom}>
          {recurs?.nom}
        </span>
        {!trans.paraulesReals && <Waves size={12} className="text-studio-mute shrink-0" aria-label="Temps per paraula aproximats" />}
        <label className="relative">
          <Search size={12} className="absolute left-4 top-6 text-studio-text-3" aria-hidden />
          <input
            value={cerca}
            onChange={(ev) => setCerca(ev.target.value)}
            onKeyDown={(ev) => ev.stopPropagation()}
            placeholder="Cerca"
            aria-label="Cerca a la transcripció"
            className={`w-[104px] h-24 pl-18 pr-4 text-[12px] bg-studio-3 text-studio-text placeholder:text-studio-mute border border-studio-line-strong rounded-[4px] ${FOCUS}`}
          />
        </label>
      </div>
      {sel && editable && (
        <div className="h-28 px-10 flex items-center gap-4 border-b border-studio-line bg-studio-2 shrink-0" aria-live="polite">
          <span className="font-mono text-[11px] text-studio-text-3 flex-1">{sel.b - sel.a + 1} paraules</span>
          <BotoText onClick={() => retalla("inici")}>Entrada</BotoText>
          <BotoText onClick={() => retalla("fi")}>Sortida</BotoText>
          <BotoText onClick={afegeix}>Afegeix</BotoText>
        </div>
      )}
      <div className="flex-1 min-h-0 overflow-y-auto px-10 py-8 space-y-12">
        {segments.map((s) => {
          if (q && !s.text.toLowerCase().includes(q)) return null;
          return (
            <div key={s.idx}>
              <div className="flex items-center gap-6 mb-2">
                <span className="w-2 h-12 rounded-[1px]" style={{ background: projecte.context.regidors.find((r) => r.id === s.regidorId)?.grup?.color ?? "#5C5C5C" }} aria-hidden />
                <span className="text-[11px] font-medium text-studio-text-2">{nomParlant(s, projecte.context.regidors)}</span>
                <button type="button" onClick={() => rep.seek(tLiniaDe(clip, s.start))} className={`font-mono text-[10px] text-studio-text-3 hover:text-studio-text ${FOCUS}`}>
                  {formatOrigen(s.start)}
                </button>
              </div>
              <p className="text-[13px] leading-[1.55]">
                {s.paraules.map((w, i) => {
                  const g = idxGlobal.get(w)!;
                  const dins = (w.inici + w.fi) / 2 >= clip.entrada && (w.inici + w.fi) / 2 <= clip.sortida;
                  const actual = tRec != null && tRec >= w.inici && tRec < w.fi;
                  const marcada = sel && g >= sel.a && g <= sel.b;
                  return (
                    <span key={i}>
                      <button
                        type="button"
                        onClick={(ev) => {
                          if (ev.shiftKey && ancora.current != null) setRang({ a: ancora.current, b: g });
                          else {
                            ancora.current = g;
                            setRang({ a: g, b: g });
                            if (dins) rep.seek(tLiniaDe(clip, w.inici));
                          }
                        }}
                        className={`rounded-[2px] ${FOCUS} ${marcada ? "bg-accent/30 text-studio-text" : dins ? "text-studio-text hover:bg-studio-4" : "text-studio-mute hover:text-studio-text-2"} ${
                          actual ? "underline decoration-accent decoration-2 underline-offset-4" : ""
                        }`}
                      >
                        {w.t}
                      </button>{" "}
                    </span>
                  );
                })}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
