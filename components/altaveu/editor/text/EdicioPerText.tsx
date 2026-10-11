"use client";

/**
 * A1 · Edició per text (pestanya esquerra «Text»): la pista principal com un
 * document. Esborrar paraules treu els trams del vídeo (Supr), les frases es
 * poden moure amunt o avall i els blocs (clips) es reordenen arrossegant-los.
 * Tot passa per l'historial (Ctrl+Z). Inclou A3 (crosses) i accessos a A2
 * (silencis), A7 (cites), A5 (subtítols) i A8 (transparència).
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, MoreHorizontal, Search, Undo2 } from "lucide-react";
import { eliminaParaules, mouFrase, posaCrosses, posaTransparencia, reordenaFrases, tramsDeCrosses, treuTrams } from "@/lib/altaveu/accions";
import { pistaPrincipal, type Clip } from "@/lib/altaveu/edicio";
import { fiClip, tLiniaDe, tRecursDe } from "@/lib/altaveu/temps";
import { detectaCrosses, llistaCrosses } from "@/lib/altaveu/text/crosses";
import { documentDeText, esClipDeText, normalitzaParaula, type ParaulaDeClip } from "@/lib/altaveu/text/paraules";
import { useEditor, useEstatReproductor, useTemps } from "../EditorContext";
import { formatTC } from "../format";
import { BotoIcona, BotoText, FOCUS, ItemMenu, Menu, SeparadorMenu } from "../ui";
import { importaFitxerSubtitols } from "./subtitols-fitxer";
import { useTranscripcions } from "./transcripcions";
import { CLASSE_CAMP, aLaPrincipal } from "./ui-text";

interface Bloc {
  clip: Clip;
  paraules: ParaulaDeClip[];
  /** índex global de la primera paraula */
  base: number;
}

type Rang = { a: number; b: number };

export function EdicioPerText() {
  const c = useEditor();
  const { e, ed, rep, editable } = c;
  const trans = useTranscripcions();
  const t = useTemps(rep, 10);
  const { reproduint } = useEstatReproductor(rep);
  const [rang, setRang] = useState<Rang | null>(null);
  const [crosses, setCrosses] = useState(false);
  const [cerca, setCerca] = useState("");
  const [menu, setMenu] = useState(false);
  const [llista, setLlista] = useState(false);
  const ancora = useRef<number | null>(null);
  const arrossegant = useRef(false);
  const arrosBloc = useRef<string | null>(null);

  const blocs = useMemo((): Bloc[] => {
    let base = 0;
    return documentDeText(e, trans).map((d) => {
      const b = { clip: d.clip, paraules: d.paraules, base };
      base += d.paraules.length;
      return b;
    });
  }, [e, trans]);
  const totes = useMemo(() => blocs.flatMap((b) => b.paraules), [blocs]);
  const sel = useMemo(() => (rang ? { a: Math.min(rang.a, rang.b), b: Math.max(rang.a, rang.b) } : null), [rang]);

  // Si l'edició canvia (desfer, esborrar), la selecció ja no és vàlida
  useEffect(() => setRang(null), [e]);

  const llistaC = useMemo(() => llistaCrosses(e.ext), [e.ext]);
  const crossesPerBloc = useMemo(() => {
    if (!crosses) return null;
    const m = new Map<string, Set<number>>();
    for (const b of blocs) {
      const s = new Set<number>();
      for (const x of detectaCrosses(b.paraules, llistaC)) for (let i = x.a; i <= x.b; i++) s.add(i);
      if (s.size) m.set(b.clip.id, s);
    }
    return m;
  }, [crosses, blocs, llistaC]);
  const nCrosses = useMemo(() => (crossesPerBloc ? Array.from(crossesPerBloc.values()).reduce((s, x) => s + x.size, 0) : 0), [crossesPerBloc]);

  // Paraula actual (capçal)
  const actual = useMemo(() => {
    const b = blocs.find((x) => t >= x.clip.inici && t < fiClip(x.clip));
    if (!b || !b.paraules.length || !esClipDeText(b.clip)) return null;
    const tr = tRecursDe(b.clip, t);
    let k = -1;
    for (let i = 0; i < b.paraules.length; i++) if (b.paraules[i].inici <= tr) k = i;
    return k >= 0 && tr <= b.paraules[k].fi + 0.4 ? { clipId: b.clip.id, i: k } : null;
  }, [blocs, t]);

  const q = normalitzaParaula(cerca.trim());

  const esborra = useCallback(() => {
    if (!sel || !editable) return;
    const perClip: Record<string, { paraules: ParaulaDeClip[]; esborra: number[] }> = {};
    for (let g = sel.a; g <= sel.b; g++) {
      const w = totes[g];
      const b = blocs.find((x) => x.clip.id === w.clipId)!;
      (perClip[w.clipId] ??= { paraules: b.paraules, esborra: [] }).esborra.push(w.i);
    }
    const n = sel.b - sel.a + 1;
    ed.canvia(n === 1 ? "Esborra una paraula" : `Esborra ${n} paraules`, (x) => eliminaParaules(x, perClip));
    setRang(null);
  }, [sel, editable, totes, blocs, ed]);

  const mou = (dir: -1 | 1) => {
    if (!sel || !editable) return;
    const w0 = totes[sel.a];
    const w1 = totes[sel.b];
    if (w0.clipId !== w1.clipId) {
      c.avisa("Selecciona paraules d'un sol bloc", "error");
      return;
    }
    const b = blocs.find((x) => x.clip.id === w0.clipId)!;
    if (!esClipDeText(b.clip)) return;
    const ant = b.paraules[w0.i - 1];
    const seg = b.paraules[w1.i + 1];
    const a = ant ? Math.max(ant.fi, w0.inici - 0.02) : b.clip.entrada;
    const z = seg ? Math.max(w1.fi, seg.inici - 0.04) : b.clip.sortida;
    ed.canvia(dir < 0 ? "Mou la frase amunt" : "Mou la frase avall", (x) => mouFrase(x, b.clip.id, a, z, dir).e);
  };

  const treuCrossesAra = () => {
    if (!editable) return;
    ed.canvia("Treu les crosses", (x) => treuTrams(x, tramsDeCrosses(x, trans)));
  };

  const reordena = (desti: string) => {
    const orig = arrosBloc.current;
    arrosBloc.current = null;
    if (!orig || orig === desti || !editable) return;
    const p = pistaPrincipal(e);
    if (!p) return;
    const ids = p.clips.map((x) => x.id).filter((id) => id !== orig);
    ids.splice(ids.indexOf(desti), 0, orig);
    ed.canvia("Reordena els blocs", (x) => reordenaFrases(x, ids));
  };

  const premPeraula = useCallback(
    (g: number, ev: React.PointerEvent) => {
      if (ev.button !== 0) return;
      if (ev.shiftKey && ancora.current != null) {
        setRang({ a: ancora.current, b: g });
        return;
      }
      ancora.current = g;
      arrossegant.current = true;
      setRang({ a: g, b: g });
      const w = totes[g];
      const b = blocs.find((x) => x.clip.id === w.clipId);
      if (b && esClipDeText(b.clip)) rep.seek(tLiniaDe(b.clip, w.inici));
    },
    [totes, blocs, rep],
  );
  const entraParaula = useCallback((g: number) => {
    if (arrossegant.current && ancora.current != null) setRang({ a: ancora.current, b: g });
  }, []);
  useEffect(() => {
    const amunt = () => (arrossegant.current = false);
    window.addEventListener("pointerup", amunt);
    return () => window.removeEventListener("pointerup", amunt);
  }, []);

  const teText = blocs.some((b) => b.paraules.length);

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="h-28 px-10 flex items-center gap-4 border-b border-studio-line shrink-0">
        <label className="relative flex-1 min-w-0">
          <Search size={12} className="absolute left-6 top-6 text-studio-text-3" aria-hidden />
          <input value={cerca} onChange={(ev) => setCerca(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} placeholder="Cerca" aria-label="Cerca al text" className={`w-full pl-20 ${CLASSE_CAMP} ${FOCUS}`} />
        </label>
        <BotoText actiu={crosses} onClick={() => setCrosses((v) => !v)} title="Crosses">
          Crosses
        </BotoText>
        <BotoIcona icona={Undo2} label={ed.etiquetaDesfer ? `Desfés: ${ed.etiquetaDesfer}` : "Desfés"} drecera="Ctrl+Z" disabled={!ed.potDesfer} onClick={() => ed.desfes()} />
        <span className="relative">
          <BotoIcona icona={MoreHorizontal} label="Més" onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} />
          {menu && (
            <Menu label="Edició per text" onTanca={() => setMenu(false)} className="right-0 top-28 w-[220px]">
              <ItemMenu disabled={!editable} onClick={() => (setMenu(false), c.dialegs.obre("p1.silencis"))}>
                Treu silencis…
              </ItemMenu>
              <ItemMenu disabled={!editable || !aLaPrincipal(c)} onClick={() => (setMenu(false), c.dialegs.obre("p1.cites"))}>
                Muntatge de cites…
              </ItemMenu>
              <ItemMenu disabled={!editable} onClick={() => (setMenu(false), void importaFitxerSubtitols(c, null, { desDelCapcal: true }))}>
                Importa subtítols al capçal…
              </ItemMenu>
              <SeparadorMenu />
              <ItemMenu actiu={!!e.transparencia?.avisos} disabled={!editable} onClick={() => ed.canvia("Avisos de manipulació", (x) => posaTransparencia(x, { avisos: !x.transparencia?.avisos }))}>
                Mostra avisos de muntatge
              </ItemMenu>
              <ItemMenu actiu={!!e.transparencia?.marcaTalls} disabled={!editable} onClick={() => ed.canvia("Marca els talls", (x) => posaTransparencia(x, { marcaTalls: !x.transparencia?.marcaTalls }))}>
                Marca els talls al vídeo
              </ItemMenu>
            </Menu>
          )}
        </span>
      </div>

      {sel && editable && (
        <div className="h-28 px-10 flex items-center gap-4 border-b border-studio-line bg-studio-2 shrink-0" aria-live="polite">
          <span className="font-mono text-[11px] text-studio-text-3 flex-1">{sel.b - sel.a + 1} paraules</span>
          <BotoIcona icona={ArrowUp} label="Mou amunt" onClick={() => mou(-1)} />
          <BotoIcona icona={ArrowDown} label="Mou avall" onClick={() => mou(1)} />
          <BotoText onClick={esborra} title="Supr">
            Esborra
          </BotoText>
        </div>
      )}
      {crosses && !sel && (
        <div className="px-10 py-4 flex items-center gap-4 border-b border-studio-line bg-studio-2 shrink-0 flex-wrap">
          <span className="font-mono text-[11px] text-studio-text-3 flex-1">{nCrosses} paraules</span>
          <BotoText onClick={() => setLlista((v) => !v)} actiu={llista}>
            Llista
          </BotoText>
          <BotoText onClick={treuCrossesAra} disabled={!editable || !nCrosses}>
            Treu-les
          </BotoText>
          {llista && <EditorLlista llista={llistaC} editable={editable} onChange={(l) => ed.canvia("Llista de crosses", (x) => posaCrosses(x, l))} />}
        </div>
      )}

      <div
        tabIndex={0}
        role="document"
        aria-label="Text de la pista principal"
        onKeyDown={(ev) => {
          if ((ev.key === "Delete" || ev.key === "Backspace") && sel) {
            ev.preventDefault();
            ev.stopPropagation();
            esborra();
          } else if (ev.key === "Escape" && sel) {
            ev.stopPropagation();
            setRang(null);
          }
        }}
        className={`flex-1 min-h-0 overflow-y-auto px-10 py-8 space-y-12 select-none ${FOCUS}`}
      >
        {!teText && <p className="py-4 text-[12px] text-studio-text-3">La pista principal no té cap clip amb transcripció.</p>}
        {blocs.map((b, k) => (
          <BlocText
            key={b.clip.id}
            bloc={b}
            n={k + 1}
            sel={sel && sel.b >= b.base && sel.a < b.base + b.paraules.length ? { a: sel.a - b.base, b: sel.b - b.base } : null}
            actual={actual?.clipId === b.clip.id ? actual.i : -1}
            seguir={reproduint}
            crosses={crossesPerBloc?.get(b.clip.id) ?? null}
            q={q}
            editable={editable}
            onPrem={premPeraula}
            onEntra={entraParaula}
            onArrossega={(id) => (arrosBloc.current = id)}
            onDeixa={reordena}
            onCapcal={() => rep.seek(b.clip.inici)}
          />
        ))}
      </div>
    </div>
  );
}

const BlocText = memo(function BlocText({
  bloc,
  n,
  sel,
  actual,
  seguir,
  crosses,
  q,
  editable,
  onPrem,
  onEntra,
  onArrossega,
  onDeixa,
  onCapcal,
}: {
  bloc: Bloc;
  n: number;
  sel: Rang | null;
  actual: number;
  seguir: boolean;
  crosses: Set<number> | null;
  q: string;
  editable: boolean;
  onPrem: (g: number, ev: React.PointerEvent) => void;
  onEntra: (g: number) => void;
  onArrossega: (clipId: string) => void;
  onDeixa: (clipId: string) => void;
  onCapcal: () => void;
}) {
  const { clip, paraules, base } = bloc;
  const refActual = useRef<HTMLSpanElement | null>(null);
  const [sobre, setSobre] = useState(false);
  useEffect(() => {
    if (seguir && refActual.current) refActual.current.scrollIntoView({ block: "nearest" });
  }, [actual, seguir]);
  return (
    <section
      onDragOver={(ev) => {
        if (!editable) return;
        ev.preventDefault();
        setSobre(true);
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={(ev) => {
        ev.preventDefault();
        setSobre(false);
        onDeixa(clip.id);
      }}
      className={`rounded-[2px] ${sobre ? "outline outline-1 outline-accent" : ""}`}
    >
      <div className="flex items-center gap-4 mb-2 group">
        {editable && (
          <span
            draggable
            onDragStart={(ev) => {
              ev.dataTransfer.effectAllowed = "move";
              ev.dataTransfer.setData("text/plain", clip.id);
              onArrossega(clip.id);
            }}
            className="text-studio-mute hover:text-studio-text-2 cursor-grab"
            aria-label={`Arrossega el bloc ${n}`}
            title="Arrossega per reordenar"
          >
            <GripVertical size={12} aria-hidden />
          </span>
        )}
        <button type="button" onClick={onCapcal} className={`font-mono text-[10px] text-studio-text-3 hover:text-studio-text ${FOCUS}`}>
          {formatTC(clip.inici)}
        </button>
        <span className="text-[11px] text-studio-text-2 truncate">{clip.nom ?? `Bloc ${n}`}</span>
      </div>
      {!paraules.length ? (
        <p className="text-[12px] text-studio-mute">Sense transcripció</p>
      ) : (
        <p className="text-[13px] leading-[1.6] text-studio-text">
          {paraules.map((w, i) => {
            const marcada = sel && i >= sel.a && i <= sel.b;
            const crossa = crosses?.has(i);
            const trobada = q.length >= 2 && normalitzaParaula(w.t).startsWith(q);
            const ant = paraules[i - 1];
            const parlant = i > 0 && w.parlant !== ant?.parlant;
            return (
              <span key={i}>
                {parlant && <br />}
                <span
                  ref={i === actual ? refActual : undefined}
                  onPointerDown={(ev) => onPrem(base + i, ev)}
                  onPointerEnter={() => onEntra(base + i)}
                  className={`cursor-text rounded-[2px] ${marcada ? "bg-accent/30" : trobada ? "bg-studio-4" : "hover:bg-studio-4"} ${crossa ? "text-studio-mute line-through decoration-warn" : ""} ${
                    i === actual ? "underline decoration-accent decoration-2 underline-offset-4" : ""
                  }`}
                >
                  {w.t}
                </span>{" "}
              </span>
            );
          })}
        </p>
      )}
    </section>
  );
});

function EditorLlista({ llista, editable, onChange }: { llista: string[]; editable: boolean; onChange: (l: string[] | null) => void }) {
  const [text, setText] = useState(llista.join(", "));
  useEffect(() => setText(llista.join(", ")), [llista]);
  return (
    <div className="w-full flex items-center gap-4 pt-4">
      <input
        value={text}
        disabled={!editable}
        onChange={(ev) => setText(ev.target.value)}
        onKeyDown={(ev) => {
          ev.stopPropagation();
          if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
        }}
        onBlur={() => {
          const l = text.split(",").map((x) => x.trim()).filter(Boolean);
          if (l.join(",") !== llista.join(",")) onChange(l);
        }}
        aria-label="Crosses, separades per comes"
        className={`flex-1 min-w-0 ${CLASSE_CAMP} ${FOCUS}`}
      />
      <BotoText onClick={() => onChange(null)} disabled={!editable} title="Llista per defecte">
        Restableix
      </BotoText>
    </div>
  );
}
