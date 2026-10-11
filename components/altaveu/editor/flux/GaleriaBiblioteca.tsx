"use client";

/**
 * Altaveu v3 (P6) — GALERIA de la biblioteca d'efectes i transicions
 * (docs/altaveu/biblioteca-efectes.md §9): natius del catàleg + `bib:*`.
 *   - cerca instantània amb sinònims en català (sense accents), categories i
 *     filtres «Sense flaixos», «Ràpides», «Favorits» i «Mostra-ho tot» (risc alt);
 *   - previsualització EN DIRECTE amb el motor (el shader real sobre el
 *     fotograma del capçal): estàtica per defecte, animada en passar-hi el
 *     ratolí o el focus; amb `prefers-reduced-motion` mai automàtica (botó ▶
 *     que la reprodueix un sol cop);
 *   - favorits i recents per usuari (VideoPreferencies), autoria i llicència
 *     (ⓘ), insígnies de cost i de fotosensibilitat (icona + text, no només color);
 *   - risc alt: diàleg de confirmació en aplicar-la;
 *   - graella amb navegació de teclat (fletxes, Intro aplica, F favorit) i
 *     anunci `aria-live` en aplicar.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle, Info, Play, Search, Star } from "lucide-react";
import { CATEGORIES_BIBLIOTECA, type CategoriaBiblioteca } from "@/lib/altaveu/cataleg/biblioteca";
import { cercaGaleria, elementsGaleria, etiquetaAccessible, type ElementGaleria } from "@/lib/altaveu/biblioteca/cerca";
import { TEXT_RISC_ALT } from "@/lib/altaveu/biblioteca/fotosensibilitat";
import { alternaFavorit, ambRecent } from "@/lib/altaveu/biblioteca/preferencies";
import { creditEntrada } from "@/lib/altaveu/biblioteca/llicencies";
import { paramsAmbDefectes, type EfecteId, type TransicioId } from "@/lib/altaveu/cataleg";
import { pistaPrincipal, trobaClip } from "@/lib/altaveu/edicio";
import { fiClip } from "@/lib/altaveu/temps";
import { useEditor, useTempsQuiet } from "../EditorContext";
import { MIME_EFECTE, MIME_TRANSICIO, useOperacions } from "../operacions";
import { BotoPrimari, BotoText, FOCUS } from "../ui";
import { Dialeg } from "./Dialeg";
import { carregaPreferencies, desaPreferencies, usePreferencies } from "./preferencies";

const MINI_W = 128;

export function useMovimentReduit(): boolean {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mq) return;
    const on = () => setR(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return r;
}

function useClipObjectiu(): string | null {
  const { e, seleccio, rep } = useEditor();
  const sel = seleccio.length === 1 ? trobaClip(e, seleccio[0])?.clip : null;
  if (sel && (sel.tipus === "video" || sel.tipus === "imatge" || sel.tipus === "fotograma")) return sel.id;
  const p = pistaPrincipal(e);
  return p?.clips.find((c) => rep.t >= c.inici && rep.t < fiClip(c))?.id ?? null;
}

/** Miniatura en directe (motor): transició a p = 0,45 o efecte amb els paràmetres per defecte; animada si `anima` */
function Miniatura({ el, dep, anima, unCop, w, h }: { el: ElementGaleria; dep: unknown; anima: boolean; unCop: number; w: number; h: number }) {
  const { rep } = useEditor();
  const ref = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  const pinta = useCallback(
    (p: number) => {
      const cv = ref.current;
      if (!cv) return;
      if (el.tipus === "transicio") rep.miniatura(cv, { transicio: el.ref, p });
      else rep.miniatura(cv, { efecte: el.ref, params: paramsAmbDefectes(el.ref, {}) });
    },
    [rep, el],
  );
  useEffect(() => {
    const t = window.setTimeout(() => pinta(0.45), 120);
    return () => window.clearTimeout(t);
  }, [pinta, dep]);
  // Animació en bucle (hover/focus) o una sola passada (botó ▶ amb moviment reduït)
  useEffect(() => {
    if (el.tipus !== "transicio" || (!anima && !unCop)) return;
    const t0 = performance.now();
    const pas = () => {
      const f = (performance.now() - t0) / 1400;
      if (!anima && f >= 1) {
        pinta(0.45);
        return;
      }
      pinta(f % 1);
      raf.current = requestAnimationFrame(pas);
    };
    raf.current = requestAnimationFrame(pas);
    return () => {
      cancelAnimationFrame(raf.current);
      pinta(0.45);
    };
  }, [anima, unCop, el.tipus, pinta]);
  return <canvas ref={ref} width={w} height={h} className="absolute inset-0 w-full h-full" aria-hidden />;
}

function Insignies({ el }: { el: ElementGaleria }) {
  return (
    <span className="absolute left-4 top-4 flex gap-3">
      {el.risc !== "cap" && (
        <span className={`inline-flex items-center gap-2 h-14 px-3 rounded-[2px] text-[9px] font-semibold ${el.risc === "alt" ? "bg-danger text-white" : "bg-warn text-black"}`} title={el.motiuRisc ?? "Pot contenir flaixos"}>
          <AlertTriangle size={9} aria-hidden />
          {el.risc === "alt" ? "Flaixos" : "Flaix"}
        </span>
      )}
      {el.cost >= 3 && (
        <span className="inline-flex items-center h-14 px-3 rounded-[2px] text-[9px] font-semibold bg-studio-0/80 text-studio-text-2" title="Render més lent (es calcula amb el renderitzador GL per CPU)">
          Lent
        </span>
      )}
    </span>
  );
}

export function GaleriaBiblioteca() {
  const c = useEditor();
  const { rep, format, editable } = c;
  const ops = useOperacions();
  const prefs = usePreferencies();
  // Rendiment: només quan el capçal s'atura (no a cada fotograma de reproducció)
  const tQuiet = useTempsQuiet(rep);
  const objectiu = useClipObjectiu();
  const reduit = useMovimentReduit();
  const idCerca = useId();
  const [tipus, setTipus] = useState<"transicio" | "efecte">("transicio");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<CategoriaBiblioteca | null>(null);
  const [senseFlaixos, setSenseFlaixos] = useState(false);
  const [rapides, setRapides] = useState(false);
  const [nomesFavorits, setNomesFavorits] = useState(false);
  const [mostraTot, setMostraTot] = useState(false);
  const [actiu, setActiu] = useState(0);
  const [hover, setHover] = useState<string | null>(null);
  const [unCop, setUnCop] = useState<{ ref: string; n: number } | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [confirma, setConfirma] = useState<ElementGaleria | null>(null);
  const [anunci, setAnunci] = useState("");
  const graella = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void carregaPreferencies();
  }, []);

  const [a, b] = format.split(":").map(Number);
  const w = MINI_W;
  const h = Math.min(Math.round((MINI_W * b) / a), 160);
  const [clau, setClau] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setClau((k) => k + 1), 300);
    return () => window.clearTimeout(t);
  }, [tQuiet, format]);

  const favorits = useMemo(() => new Set(prefs.biblioteca.favorits), [prefs.biblioteca.favorits]);
  const els = useMemo(() => elementsGaleria(tipus), [tipus]);
  const llista = useMemo(() => cercaGaleria(els, { q, categoria: cat, senseFlaixos, rapides, nomes: nomesFavorits ? favorits : null, mostraTot }), [els, q, cat, senseFlaixos, rapides, nomesFavorits, favorits, mostraTot]);
  const recents = useMemo(() => prefs.biblioteca.recents.map((r) => els.find((x) => x.ref === r)).filter((x): x is ElementGaleria => !!x).slice(0, 6), [prefs.biblioteca.recents, els]);
  const categories = useMemo(() => Array.from(new Set(els.map((x) => x.categoria))).sort((x, y) => CATEGORIES_BIBLIOTECA[x].localeCompare(CATEGORIES_BIBLIOTECA[y], "ca")), [els]);
  const amagades = useMemo(() => (mostraTot ? 0 : els.filter((x) => x.risc === "alt").length), [els, mostraTot]);

  useEffect(() => setActiu(0), [q, cat, tipus, senseFlaixos, rapides, nomesFavorits, mostraTot]);

  const fesAplica = (el: ElementGaleria) => {
    if (el.tipus === "transicio") ops.aplicaTransicio(el.ref as TransicioId);
    else ops.aplicaEfecte(el.ref as EfecteId);
    desaPreferencies({ biblioteca: ambRecent(prefs.biblioteca, el.ref) });
    setAnunci(`${el.nom} aplicada`);
  };
  const aplica = (el: ElementGaleria) => {
    if (!editable) return;
    if (el.risc === "alt") setConfirma(el);
    else fesAplica(el);
  };
  const favorit = (el: ElementGaleria) => {
    desaPreferencies({ biblioteca: alternaFavorit(prefs.biblioteca, el.ref) });
    setAnunci(favorits.has(el.ref) ? `${el.nom} tret de preferits` : `${el.nom} afegit a preferits`);
  };

  const columnes = 2;
  const onKeyGraella = (ev: React.KeyboardEvent) => {
    const n = llista.length;
    if (!n) return;
    let i = actiu;
    if (ev.key === "ArrowRight") i = Math.min(n - 1, i + 1);
    else if (ev.key === "ArrowLeft") i = Math.max(0, i - 1);
    else if (ev.key === "ArrowDown") i = Math.min(n - 1, i + columnes);
    else if (ev.key === "ArrowUp") i = Math.max(0, i - columnes);
    else if (ev.key === "Home") i = 0;
    else if (ev.key === "End") i = n - 1;
    else if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      aplica(llista[actiu]);
      return;
    } else if (ev.key.toLowerCase() === "f") {
      ev.preventDefault();
      favorit(llista[actiu]);
      return;
    } else return;
    ev.preventDefault();
    ev.stopPropagation();
    setActiu(i);
    graella.current?.querySelector<HTMLElement>(`[data-index="${i}"]`)?.focus();
  };

  const prova = (el: ElementGaleria | null) => {
    if (el && el.tipus === "efecte" && objectiu) rep.setProva({ clipId: objectiu, efecte: el.ref, params: paramsAmbDefectes(el.ref, {}) });
    else rep.setProva(null);
  };

  const chip = (actiuChip: boolean, onClick: () => void, text: React.ReactNode, title?: string) => (
    <button type="button" aria-pressed={actiuChip} onClick={onClick} title={title} className={`h-24 px-8 rounded-full text-[11px] border ${FOCUS} ${actiuChip ? "bg-accent-fill text-white border-accent-fill" : "border-studio-line-strong text-studio-text-2 hover:text-studio-text"}`}>
      {text}
    </button>
  );

  return (
    <div className="p-10 space-y-8">
      <div className="flex gap-4" role="group" aria-label="Tipus">
        {chip(tipus === "transicio", () => setTipus("transicio"), "Transicions")}
        {chip(tipus === "efecte", () => setTipus("efecte"), "Efectes")}
        <span className="flex-1" />
        <BotoText onClick={() => c.dialegs.obre("p6.credits")} title="Autoria i llicències de la biblioteca">
          Crèdits
        </BotoText>
      </div>
      <label htmlFor={idCerca} className="relative block">
        <span className="sr-only">Cerca a la biblioteca</span>
        <Search size={12} className="absolute left-8 top-1/2 -translate-y-1/2 text-studio-text-3" aria-hidden />
        <input
          id={idCerca}
          type="search"
          value={q}
          onChange={(ev) => setQ(ev.target.value)}
          onKeyDown={(ev) => {
            ev.stopPropagation();
            if (ev.key === "ArrowDown" && llista.length) {
              ev.preventDefault();
              graella.current?.querySelector<HTMLElement>(`[data-index="${actiu}"]`)?.focus();
            }
          }}
          placeholder="Cerca: remolí, flaix, paper…"
          className={`w-full h-28 pl-24 pr-8 rounded-[4px] bg-studio-0 border border-studio-line-strong text-[12px] text-studio-text placeholder:text-studio-text-3 ${FOCUS}`}
        />
      </label>
      <div className="flex flex-wrap gap-4" role="group" aria-label="Categories">
        {chip(cat === null, () => setCat(null), "Totes")}
        {categories.map((k) => chip(cat === k, () => setCat(cat === k ? null : k), CATEGORIES_BIBLIOTECA[k]))}
      </div>
      <div className="flex flex-wrap gap-4" role="group" aria-label="Filtres">
        {chip(senseFlaixos, () => setSenseFlaixos((v) => !v), "Sense flaixos", "Amaga les que tenen flaixos o parpellejos")}
        {chip(rapides, () => setRapides((v) => !v), "Ràpides", "Només les que es renderitzen ràpid")}
        {chip(nomesFavorits, () => setNomesFavorits((v) => !v), <span className="inline-flex items-center gap-3"><Star size={10} aria-hidden /> Preferits</span>)}
        {chip(mostraTot, () => setMostraTot((v) => !v), "Mostra-ho tot", "Inclou les de risc alt de flaixos (cal confirmar-les en aplicar-les)")}
      </div>
      {!q && !cat && recents.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-studio-text-3">
          <span>Recents:</span>
          {recents.map((el) => (
            <button key={el.ref} type="button" onClick={() => aplica(el)} className={`h-20 px-6 rounded-[3px] bg-studio-3 text-studio-text-2 hover:text-studio-text ${FOCUS}`}>
              {el.nom}
            </button>
          ))}
        </div>
      )}
      <p className="text-[11px] text-studio-text-3" aria-live="polite">
        {llista.length} {llista.length === 1 ? "resultat" : "resultats"}
        {amagades > 0 && !mostraTot ? ` · ${amagades} amb risc alt de flaixos amagades` : ""}
      </p>
      <div ref={graella} role="listbox" aria-label={tipus === "transicio" ? "Transicions" : "Efectes"} aria-orientation="horizontal" className="grid grid-cols-2 gap-x-8 gap-y-10" onKeyDown={onKeyGraella}>
        {llista.map((el, i) => {
          const fav = favorits.has(el.ref);
          return (
            <div key={el.ref} className="min-w-0">
              <div
                role="option"
                aria-selected={i === actiu}
                aria-label={etiquetaAccessible(el)}
                tabIndex={i === actiu ? 0 : -1}
                data-index={i}
                draggable={editable}
                onDragStart={(ev) => {
                  if (el.tipus === "transicio") ev.dataTransfer.setData(MIME_TRANSICIO, JSON.stringify({ tipus: el.ref }));
                  else ev.dataTransfer.setData(MIME_EFECTE, JSON.stringify({ efecte: el.ref }));
                  ev.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => {
                  setActiu(i);
                  aplica(el);
                }}
                // Només amb ratolí: al tàctil el «hover» quedava enganxat i la prova
                // tenyia totes les miniatures (docs/altaveu/bugs-captures.md)
                onPointerEnter={(ev) => {
                  if (ev.pointerType !== "mouse") return;
                  setHover(el.ref);
                  prova(el);
                }}
                onPointerLeave={(ev) => {
                  if (ev.pointerType !== "mouse") return;
                  setHover(null);
                  prova(null);
                }}
                onFocus={() => {
                  setActiu(i);
                  setHover(el.ref);
                }}
                onBlur={() => setHover(null)}
                className={`group relative block w-full overflow-hidden rounded-[4px] bg-studio-0 ring-1 cursor-pointer ${i === actiu ? "ring-accent" : "ring-studio-line"} hover:ring-accent ${FOCUS}`}
                style={{ aspectRatio: `${w} / ${h}` }}
              >
                <Miniatura el={el} dep={clau} w={w} h={h} anima={!reduit && hover === el.ref} unCop={unCop?.ref === el.ref ? unCop.n : 0} />
                <Insignies el={el} />
              </div>
              <div className="mt-3 flex items-center gap-2">
                <span className="flex-1 min-w-0 text-[11px] leading-[14px] text-studio-text-2 truncate" title={el.descripcio || el.nom}>
                  {el.nom}
                </span>
                {reduit && el.tipus === "transicio" && (
                  <button type="button" tabIndex={-1} aria-label={`Previsualitza ${el.nom} un cop`} title="Previsualitza un cop" onClick={() => setUnCop((u) => ({ ref: el.ref, n: (u?.n ?? 0) + 1 }))} className={`w-20 h-20 inline-flex items-center justify-center rounded-[3px] text-studio-text-3 hover:text-studio-text ${FOCUS}`}>
                    <Play size={11} aria-hidden />
                  </button>
                )}
                <button type="button" tabIndex={-1} aria-pressed={fav} aria-label={fav ? `Treu ${el.nom} de preferits` : `Afegeix ${el.nom} a preferits`} title="Preferit (F)" onClick={() => favorit(el)} className={`w-20 h-20 inline-flex items-center justify-center rounded-[3px] ${fav ? "text-warn" : "text-studio-text-3 hover:text-studio-text"} ${FOCUS}`}>
                  <Star size={11} className={fav ? "fill-current" : undefined} aria-hidden />
                </button>
                <button type="button" tabIndex={-1} aria-expanded={info === el.ref} aria-label={`Informació de ${el.nom}`} onClick={() => setInfo(info === el.ref ? null : el.ref)} className={`w-20 h-20 inline-flex items-center justify-center rounded-[3px] text-studio-text-3 hover:text-studio-text ${FOCUS}`}>
                  <Info size={11} aria-hidden />
                </button>
              </div>
              {info === el.ref && (
                <div className="mt-3 p-6 rounded-[4px] bg-studio-3 text-[11px] leading-[15px] text-studio-text-2 space-y-2">
                  {el.descripcio && <p>{el.descripcio}</p>}
                  {el.biblioteca ? <p className="text-studio-text-3">{creditEntrada(el.biblioteca)}</p> : <p className="text-studio-text-3">Nativa d&apos;ffmpeg (xfade / filtres).</p>}
                  {el.risc !== "cap" && <p className={el.risc === "alt" ? "text-danger" : "text-warn"}>{el.motiuRisc ?? "Pot contenir flaixos."}</p>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!llista.length && <p className="text-[12px] text-studio-text-3">Cap resultat. Prova un sinònim (p. ex. «gir», «llum», «paper») o treu algun filtre.</p>}
      <div className="sr-only" aria-live="polite" role="status">
        {anunci}
      </div>
      {confirma && (
        <Dialeg
          titol="Risc de flaixos"
          onTanca={() => setConfirma(null)}
          ample="w-[420px]"
          peu={
            <>
              <BotoText onClick={() => setConfirma(null)}>Cancel·la</BotoText>
              <BotoPrimari
                onClick={() => {
                  fesAplica(confirma);
                  setConfirma(null);
                }}
              >
                Aplica igualment
              </BotoPrimari>
            </>
          }
        >
          <div className="p-12 space-y-8 text-[12px] text-studio-text-2">
            <p className="flex items-start gap-6 text-studio-text">
              <AlertTriangle size={16} className="text-danger shrink-0 mt-1" aria-hidden />
              <span>{TEXT_RISC_ALT}</span>
            </p>
            <p>
              «{confirma.nom}»: {confirma.motiuRisc ?? "flaixos ràpids."} Valora una alternativa sense flaixos o avisa al principi del vídeo.
            </p>
          </div>
        </Dialeg>
      )}
    </div>
  );
}
