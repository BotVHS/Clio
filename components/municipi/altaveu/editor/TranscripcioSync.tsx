"use client";

/**
 * Transcripció sincronitzada (docs/altaveu/disseny.md §8): clic a una paraula →
 * hi salta el capçal; seleccionar text (o, a mòbil, mantenir premuda una
 * paraula i tocar-ne una altra) → «Defineix el tall» / «Elimina del clip» /
 * «Copia». Les paraules fora dels trams queden atenuades; les eliminades amb un
 * tall intern, ratllades.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Copy, Crosshair, Scissors, Search, Trash2, X } from "lucide-react";
import { arrodoneix, tallDe, type Tram } from "@/lib/altaveu";
import { copiaText } from "@/components/municipi/plens/ui";
import { ESTUDI } from "../estudi";
import { useEditor, type InfoParlant } from "./EditorContext";
import { useTempsDerivat } from "./usePlayer";
import { clamp, formatPle, paraulaEnTemps, treuInterval, vibra, type ParaulaCtx, type SegmentCtx } from "./util";

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}·]/gu, "");

type EstatParaula = "dins" | "fora" | "eliminada";

function estatParaula(w: ParaulaCtx, trams: Tram[], tall: { inici: number; fi: number }): EstatParaula {
  const m = (w.inici + w.fi) / 2;
  if (trams.some((t) => m >= t.inici && m <= t.fi)) return "dins";
  if (m > tall.inici && m < tall.fi) return "eliminada";
  return "fora";
}

export function TranscripcioSync({ onTanca }: { onTanca?: () => void }) {
  const { clip, e, ed, player, paraules, parlant, potEditar, mobil, avisa, material } = useEditor();
  const actiu = useTempsDerivat(player, (t) => paraulaEnTemps(paraules.totes, t));
  const [sel, setSel] = useState<{ a: number; b: number } | null>(null);
  const [tria, setTria] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [cercaOberta, setCercaOberta] = useState(false);
  const [coinc, setCoinc] = useState(0);
  const llistaRef = useRef<HTMLDivElement>(null);
  const scrollUsuari = useRef(0);
  const [lluny, setLluny] = useState(false);
  const tall = tallDe(e.trams);

  const resultats = useMemo(() => {
    const n = norm(q);
    if (n.length < 2) return [] as number[];
    return paraules.totes.filter((w) => norm(w.t).includes(n)).map((w) => w.i);
  }, [q, paraules.totes]);
  const resSet = useMemo(() => new Set(resultats), [resultats]);

  // La paraula actual es manté visible (excepte si l'usuari ha fet scroll fa poc)
  useEffect(() => {
    if (actiu < 0) return;
    const cont = llistaRef.current;
    const el = cont?.querySelector<HTMLElement>(`[data-i="${actiu}"]`);
    if (!cont || !el) return;
    const r = el.getBoundingClientRect();
    const rc = cont.getBoundingClientRect();
    const fora = r.top < rc.top + 24 || r.bottom > rc.bottom - 24;
    if (!fora) {
      setLluny(false);
      return;
    }
    if (Date.now() - scrollUsuari.current < 4000) {
      setLluny(true);
      return;
    }
    const reduit = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cont.scrollTo({ top: cont.scrollTop + (r.top - rc.top) - rc.height / 3, behavior: reduit ? "auto" : "smooth" });
  }, [actiu]);

  const tornaAlCapcal = () => {
    scrollUsuari.current = 0;
    setLluny(false);
    const cont = llistaRef.current;
    const el = cont?.querySelector<HTMLElement>(`[data-i="${actiu}"]`);
    if (cont && el) cont.scrollTo({ top: el.offsetTop - cont.clientHeight / 3 });
  };

  const salta = (i: number) => {
    const w = paraules.totes[i];
    if (w) player.seek(w.inici);
  };

  const onMouseUp = () => {
    if (mobil) return;
    const s = window.getSelection();
    if (!s || s.isCollapsed || !llistaRef.current) return;
    const idx = (n: Node | null) => {
      const el = (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>("[data-i]");
      return el && llistaRef.current?.contains(el) ? Number(el.dataset.i) : null;
    };
    const a = idx(s.anchorNode);
    const b = idx(s.focusNode);
    if (a == null || b == null) return;
    setSel({ a: Math.min(a, b), b: Math.max(a, b) });
  };

  const clicParaula = (i: number, ev: React.MouseEvent) => {
    if (tria != null) {
      setSel({ a: Math.min(tria, i), b: Math.max(tria, i) });
      setTria(null);
      vibra(8);
      return;
    }
    if (ev.shiftKey && sel) {
      setSel({ a: Math.min(sel.a, i), b: Math.max(sel.b, i) });
      return;
    }
    const s = window.getSelection();
    if (s && !s.isCollapsed) return;
    setSel(null);
    salta(i);
  };

  // Mòbil: mantenir premuda una paraula inicia la selecció
  const premut = useRef<{ i: number; x: number; y: number; timer: number } | null>(null);
  const onPointerDownParaula = (i: number, ev: React.PointerEvent) => {
    if (!mobil || !potEditar) return;
    const timer = window.setTimeout(() => {
      setTria(i);
      setSel({ a: i, b: i });
      vibra(10);
      premut.current = null;
    }, 450);
    premut.current = { i, x: ev.clientX, y: ev.clientY, timer };
  };
  const cancelaPremut = (ev?: React.PointerEvent) => {
    const p = premut.current;
    if (!p) return;
    if (ev && ev.type === "pointermove" && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 8) return;
    window.clearTimeout(p.timer);
    premut.current = null;
  };

  const ws = sel ? paraules.totes.slice(sel.a, sel.b + 1) : [];
  const definiex = () => {
    if (!sel || !ws.length) return;
    const a = clamp(ws[0].inici - 0.12, material.inici, material.fi);
    const b = clamp(ws[ws.length - 1].fi + 0.2, material.inici, material.fi);
    if (b - a < 0.5) return;
    ed.canvia("Defineix el tall des del text", (x) => ({ ...x, trams: [{ id: x.trams[0]?.id ?? "t1", inici: arrodoneix(a), fi: arrodoneix(b) }] }));
    player.seek(a);
    setSel(null);
    window.getSelection()?.removeAllRanges();
    avisa(`Tall definit: ${ws.length} paraules`);
  };
  const elimina = () => {
    if (!sel || !ws.length) return;
    const a = ws[0].inici - 0.02;
    const b = ws[ws.length - 1].fi + 0.02;
    const nous = treuInterval(e.trams, a, b);
    if (!nous) {
      avisa("No es pot eliminar tot el clip");
      return;
    }
    ed.canvia(`Elimina ${ws.length} paraules`, (x) => ({ ...x, trams: treuInterval(x.trams, a, b) ?? x.trams }));
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };
  const copia = async () => {
    const ok = await copiaText(ws.map((w) => w.t).join(" "));
    avisa(ok ? "Text copiat" : "No s'ha pogut copiar");
  };

  const veuCoinc = (dir: 1 | -1) => {
    if (!resultats.length) return;
    const n = (coinc + dir + resultats.length) % resultats.length;
    setCoinc(n);
    salta(resultats[n]);
    scrollUsuari.current = 0;
  };

  // Estat de cada paraula (només canvia amb els trams)
  const estats = useMemo(
    () => paraules.totes.map((w) => estatParaula(w, e.trams, { inici: tall.inici, fi: tall.fi })),
    [paraules.totes, e.trams, tall.inici, tall.fi],
  );

  // Gestors estables (perquè SegmentBloc no es torni a pintar a cada fotograma)
  const h = useRef({ clicParaula, onPointerDownParaula, cancelaPremut, seek: player.seek });
  h.current = { clicParaula, onPointerDownParaula, cancelaPremut, seek: player.seek };
  const onClic = useCallback((i: number, ev: React.MouseEvent) => h.current.clicParaula(i, ev), []);
  const onPd = useCallback((i: number, ev: React.PointerEvent) => h.current.onPointerDownParaula(i, ev), []);
  const onPc = useCallback((ev?: React.PointerEvent) => h.current.cancelaPremut(ev), []);
  const onSeek = useCallback((t: number) => h.current.seek(t), []);

  return (
    <div className="h-full min-h-0 flex flex-col bg-slate-900">
      <div className="h-[40px] shrink-0 px-12 flex items-center gap-8 border-b border-slate-800">
        <h2 className={`flex-1 ${ESTUDI.seccio}`}>Transcripció</h2>
        {cercaOberta ? (
          <span className="flex items-center gap-2">
            <span className="relative">
              <Search size={12} className="absolute left-6 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
              <input
                autoFocus
                value={q}
                onChange={(ev) => {
                  setQ(ev.target.value);
                  setCoinc(0);
                }}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") veuCoinc(ev.shiftKey ? -1 : 1);
                  if (ev.key === "Escape") {
                    setCercaOberta(false);
                    setQ("");
                  }
                  ev.stopPropagation();
                }}
                placeholder="Cerca…"
                aria-label="Cerca a la transcripció"
                className="w-[120px] h-[28px] pl-22 pr-6 rounded-small bg-slate-800 border border-slate-700 text-[12px] text-slate-100 placeholder:text-slate-500 outline-none focus:border-sky-400"
              />
            </span>
            <span className="text-[11px] tabular-nums text-slate-400 w-[36px] text-center">{resultats.length ? `${coinc + 1}/${resultats.length}` : q.length > 1 ? "0" : ""}</span>
            <button type="button" aria-label="Coincidència anterior" onClick={() => veuCoinc(-1)} className={`${ESTUDI.icona} w-[24px] h-[24px]`}>
              <ChevronUp size={13} aria-hidden />
            </button>
            <button type="button" aria-label="Coincidència següent" onClick={() => veuCoinc(1)} className={`${ESTUDI.icona} w-[24px] h-[24px]`}>
              <ChevronDown size={13} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Tanca la cerca"
              onClick={() => {
                setCercaOberta(false);
                setQ("");
              }}
              className={`${ESTUDI.icona} w-[24px] h-[24px]`}
            >
              <X size={13} aria-hidden />
            </button>
          </span>
        ) : (
          <button type="button" aria-label="Cerca a la transcripció" title="Cerca (Ctrl+F)" onClick={() => setCercaOberta(true)} data-cerca-transcripcio className={`${ESTUDI.icona} w-[28px] h-[28px]`}>
            <Search size={14} aria-hidden />
          </button>
        )}
        {onTanca && (
          <button type="button" aria-label="Plega la transcripció" title="Plega la transcripció (Ctrl+[)" onClick={onTanca} className={`${ESTUDI.icona} w-[28px] h-[28px]`}>
            <X size={14} aria-hidden />
          </button>
        )}
      </div>

      {tria != null && (
        <div className="h-[40px] shrink-0 px-12 flex items-center gap-8 bg-sky-500/15 text-sky-100 text-[12px]" role="status">
          <span className="flex-1">Toca l&apos;última paraula del tall</span>
          <button
            type="button"
            onClick={() => {
              setTria(null);
              setSel(null);
            }}
            className="h-[32px] px-10 rounded-small font-semibold hover:bg-white/10"
          >
            Cancel·la
          </button>
        </div>
      )}

      {sel && tria == null && potEditar && (
        <div className="shrink-0 px-8 py-6 flex flex-wrap items-center gap-4 border-b border-slate-800 bg-slate-800/60" role="toolbar" aria-label="Accions sobre la selecció">
          <span className="text-[11px] text-slate-400 px-4">
            {ws.length} {ws.length === 1 ? "paraula" : "paraules"}
          </span>
          <button type="button" onClick={definiex} className={`${ESTUDI.botoFantasma} ${mobil ? "h-[40px]" : "h-[30px]"} px-8 text-[12px] !text-white`}>
            <Scissors size={13} aria-hidden /> Defineix el tall
          </button>
          <button type="button" onClick={elimina} className={`${ESTUDI.botoFantasma} ${mobil ? "h-[40px]" : "h-[30px]"} px-8 text-[12px]`}>
            <Trash2 size={13} aria-hidden /> Elimina del clip
          </button>
          <button type="button" onClick={copia} className={`${ESTUDI.botoFantasma} ${mobil ? "h-[40px]" : "h-[30px]"} px-8 text-[12px]`}>
            <Copy size={13} aria-hidden /> Copia
          </button>
          <button
            type="button"
            aria-label="Treu la selecció"
            onClick={() => {
              setSel(null);
              window.getSelection()?.removeAllRanges();
            }}
            className={`${ESTUDI.icona} ${mobil ? "w-[40px] h-[40px]" : "w-[28px] h-[28px]"} ml-auto`}
          >
            <X size={14} aria-hidden />
          </button>
        </div>
      )}

      <div className="relative flex-1 min-h-0">
        <div
          ref={llistaRef}
          onMouseUp={onMouseUp}
          onWheel={() => (scrollUsuari.current = Date.now())}
          onTouchMove={() => (scrollUsuari.current = Date.now())}
          className={`h-full overflow-y-auto overscroll-contain px-14 py-10 space-y-14 text-[14px] leading-[1.7] ${mobil ? "[-webkit-touch-callout:none] select-none" : ""}`}
          lang="ca"
        >
          {paraules.segments.length === 0 && <p className="text-[12px] text-slate-400">No hi ha transcripció per a aquest fragment.</p>}
          {!clip.context.paraulesReals && paraules.segments.length > 0 && (
            <p className="text-[11px] text-slate-400">Temps per paraula aproximats: el karaoke i la imantació a paraules poden anar lleugerament desfasats.</p>
          )}
          {paraules.segments.map((s, k) => {
            const p0 = s.paraules[0]?.i ?? -1;
            const p1 = s.paraules[s.paraules.length - 1]?.i ?? -2;
            const prev = paraules.segments[k - 1];
            const parlantCanvia = !prev || (prev.seg.regidorId ?? prev.seg.speaker) !== (s.seg.regidorId ?? s.seg.speaker);
            return (
              <SegmentBloc
                key={s.seg.idx}
                s={s}
                info={parlant(s.seg.regidorId ?? s.seg.speaker)}
                capcalera={parlantCanvia}
                actiu={actiu >= p0 && actiu <= p1 ? actiu : -1}
                passat={actiu > p1}
                estats={estats}
                sel={sel && sel.b >= p0 && sel.a <= p1 ? sel : null}
                resultats={resSet}
                dinsAnterior={p0 > 0 ? estats[p0 - 1] === "dins" : false}
                onClic={onClic}
                onPointerDown={onPd}
                onPointerCancel={onPc}
                onSeek={onSeek}
              />
            );
          })}
        </div>
        {lluny && (
          <button
            type="button"
            onClick={tornaAlCapcal}
            className="absolute bottom-10 left-1/2 -translate-x-1/2 inline-flex items-center gap-4 h-[28px] px-10 rounded-pill bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-100 shadow-[0_8px_30px_rgba(0,0,0,0.5)] hover:bg-slate-700"
          >
            <Crosshair size={12} aria-hidden /> Torna al capçal
          </button>
        )}
      </div>
    </div>
  );
}

const SegmentBloc = memo(function SegmentBloc({
  s,
  info,
  capcalera,
  actiu,
  passat,
  estats,
  sel,
  resultats,
  dinsAnterior,
  onClic,
  onPointerDown,
  onPointerCancel,
  onSeek,
}: {
  s: SegmentCtx;
  info: InfoParlant;
  capcalera: boolean;
  actiu: number;
  passat: boolean;
  estats: EstatParaula[];
  sel: { a: number; b: number } | null;
  resultats: Set<number>;
  dinsAnterior: boolean;
  onClic: (i: number, ev: React.MouseEvent) => void;
  onPointerDown: (i: number, ev: React.PointerEvent) => void;
  onPointerCancel: (ev?: React.PointerEvent) => void;
  onSeek: (t: number) => void;
}) {
  let dinsPrev = dinsAnterior;
  return (
    <div>
      {capcalera && (
        <p className="flex items-center gap-6 text-[11px] font-semibold text-slate-300 mb-2">
          <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ background: info.color }} aria-hidden />
          <span className="truncate">{info.nom}</span>
          {info.grup && <span className="text-slate-400 font-medium">· {info.grup}</span>}
          <button type="button" onClick={() => onSeek(s.seg.start)} className="tabular-nums text-slate-400 font-medium hover:text-sky-300">
            · {formatPle(s.seg.start)}
          </button>
        </p>
      )}
      <p>
        {s.paraules.map((w) => {
          const est = estats[w.i];
          const dins = est === "dins";
          const marca = dins !== dinsPrev;
          dinsPrev = dins;
          const esActiu = w.i === actiu;
          const seleccionada = sel && w.i >= sel.a && w.i <= sel.b;
          const cls = esActiu
            ? "bg-sky-400/25 text-white rounded-[3px]"
            : seleccionada
              ? "bg-sky-500/30 text-white"
              : est === "eliminada"
                ? "line-through decoration-red-400/70 text-slate-500"
                : est === "fora"
                  ? "text-slate-500"
                  : passat || (actiu >= 0 && w.i < actiu)
                    ? "text-slate-300"
                    : "text-slate-100";
          return (
            <span key={w.i}>
              {marca && <span aria-hidden className="inline-block w-[2px] h-[1em] bg-amber-400 align-[-2px] mx-2" />}
              <span
                data-i={w.i}
                onClick={(ev) => onClic(w.i, ev)}
                onPointerDown={(ev) => onPointerDown(w.i, ev)}
                onPointerUp={() => onPointerCancel()}
                onPointerMove={onPointerCancel}
                onPointerCancel={() => onPointerCancel()}
                className={`cursor-pointer hover:underline decoration-slate-500 underline-offset-4 ${cls} ${resultats.has(w.i) ? "outline outline-1 outline-amber-300/70 rounded-[2px]" : ""}`}
              >
                {w.t}
              </span>{" "}
            </span>
          );
        })}
      </p>
    </div>
  );
});
