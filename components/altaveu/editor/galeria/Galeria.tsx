"use client";

/**
 * Galeries (docs/altaveu/v2-pla.md §11.1): efectes i transicions amb miniatura
 * EN DIRECTE (el shader real aplicat al fotograma del capçal), textos, rètols i
 * adhesius. Clic: aplica a la selecció (o al capçal). Arrossegar: a la línia de
 * temps. En passar el ratolí per un efecte, es prova temporalment al visor.
 */

import { useEffect, useRef, useState } from "react";
import { ADHESIUS, ATRIBUCIO_ADHESIUS, EFECTES, EFECTE_IDS, TRANSICIONS, TRANSICIO_IDS, paramsAmbDefectes, type EfecteId, type TransicioId } from "@/lib/altaveu/cataleg";
import { pistaPrincipal, trobaClip } from "@/lib/altaveu/edicio";
import { fiClip } from "@/lib/altaveu/temps";
import { estilTextCss } from "../../motor/CapaGrafics";
import { useEditor, useTempsQuiet } from "../EditorContext";
import { MIME_EFECTE, MIME_GRAFIC, MIME_TRANSICIO, PRESETS_TEXT, clipTextPreset, useOperacions, type DragGrafic } from "../operacions";
import { FOCUS } from "../ui";

const MINI_W = 128;

/** Clip on es provaria un efecte: el seleccionat (si en pot tenir) o el de la principal al capçal */
function useClipObjectiu(): string | null {
  const { e, seleccio, rep } = useEditor();
  const sel = seleccio.length === 1 ? trobaClip(e, seleccio[0])?.clip : null;
  if (sel && (sel.tipus === "video" || sel.tipus === "imatge" || sel.tipus === "fotograma")) return sel.id;
  const p = pistaPrincipal(e);
  return p?.clips.find((c) => rep.t >= c.inici && rep.t < fiClip(c))?.id ?? null;
}

function useMidaMiniatura(): { w: number; h: number } {
  const { format } = useEditor();
  const [a, b] = format.split(":").map(Number);
  const h = Math.round((MINI_W * b) / a);
  return { w: MINI_W, h: Math.min(h, 160) };
}

function Tessela({
  nom,
  children,
  onClick,
  onEnter,
  onLeave,
  drag,
  aspecte,
  title,
}: {
  nom: string;
  children: React.ReactNode;
  onClick: () => void;
  onEnter?: () => void;
  onLeave?: () => void;
  drag?: { mime: string; dades: unknown };
  aspecte: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Previsualització només amb ratolí o focus de teclat: al tàctil quedava enganxada
      onPointerEnter={(ev) => ev.pointerType === "mouse" && onEnter?.()}
      onPointerLeave={(ev) => ev.pointerType === "mouse" && onLeave?.()}
      onFocus={(ev) => ev.currentTarget.matches(":focus-visible") && onEnter?.()}
      onBlur={onLeave}
      title={title ?? nom}
      draggable={!!drag}
      onDragStart={(ev) => {
        if (!drag) return;
        ev.dataTransfer.setData(drag.mime, JSON.stringify(drag.dades));
        ev.dataTransfer.effectAllowed = "copy";
      }}
      className={`group text-left min-w-0 ${FOCUS} rounded-[4px]`}
    >
      <span className={`relative block w-full overflow-hidden rounded-[4px] bg-studio-0 ring-1 ring-studio-line group-hover:ring-accent`} style={{ aspectRatio: aspecte }}>
        {children}
      </span>
      <span className="block mt-3 text-[11px] leading-[14px] text-studio-text-2 group-hover:text-studio-text truncate">{nom}</span>
    </button>
  );
}

function CanvasMiniatura({ pinta, dep }: { pinta: (cv: HTMLCanvasElement) => boolean; dep: unknown }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = useMidaMiniatura();
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (ref.current) pinta(ref.current);
    }, 120);
    return () => window.clearTimeout(t);
  }, [pinta, dep]);
  return <canvas ref={ref} width={w} height={h} className="absolute inset-0 w-full h-full" aria-hidden />;
}

export function GaleriaEfectes() {
  const { rep, format } = useEditor();
  const ops = useOperacions();
  // Rendiment: només quan el capçal s'atura (no a cada fotograma de reproducció)
  const tQuiet = useTempsQuiet(rep);
  const objectiu = useClipObjectiu();
  const { w, h } = useMidaMiniatura();
  const ids = EFECTE_IDS.filter((id) => EFECTES[id].fase === "mvp" && EFECTES[id].categoria !== "audio");
  // Les miniatures es refan quan canvia el fotograma (amb un retard: no a cada fotograma de reproducció)
  const [clau, setClau] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setClau((k) => k + 1), 250);
    return () => window.clearTimeout(t);
  }, [tQuiet, format]);
  return (
    <div className="p-10 grid grid-cols-2 gap-x-8 gap-y-10">
      {ids.map((id) => (
        <Tessela
          key={id}
          nom={EFECTES[id].nom}
          aspecte={`${w} / ${h}`}
          onClick={() => ops.aplicaEfecte(id)}
          onEnter={() => objectiu && rep.setProva({ clipId: objectiu, efecte: id as EfecteId, params: paramsAmbDefectes(id, {}) })}
          onLeave={() => rep.setProva(null)}
          drag={{ mime: MIME_EFECTE, dades: { efecte: id } }}
        >
          <CanvasMiniatura dep={clau} pinta={(cv) => rep.miniatura(cv, { efecte: id, params: paramsAmbDefectes(id, {}) })} />
        </Tessela>
      ))}
    </div>
  );
}

function MiniaturaTransicio({ id, dep }: { id: TransicioId; dep: unknown }) {
  const { rep } = useEditor();
  const ref = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  const { w, h } = useMidaMiniatura();
  const pinta = (p: number) => ref.current && rep.miniatura(ref.current, { transicio: id, p });
  useEffect(() => {
    const t = window.setTimeout(() => pinta(0.45), 140);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dep, id]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      className="absolute inset-0 w-full h-full"
      aria-hidden
      onPointerEnter={(ev) => {
        if (ev.pointerType !== "mouse" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
        const t0 = performance.now();
        const pas = () => {
          pinta(((performance.now() - t0) / 1200) % 1);
          raf.current = requestAnimationFrame(pas);
        };
        raf.current = requestAnimationFrame(pas);
      }}
      onPointerLeave={() => {
        cancelAnimationFrame(raf.current);
        pinta(0.45);
      }}
    />
  );
}

export function GaleriaTransicions() {
  const { rep } = useEditor();
  const ops = useOperacions();
  // Rendiment: només quan el capçal s'atura (no a cada fotograma de reproducció)
  const tQuiet = useTempsQuiet(rep);
  const { w, h } = useMidaMiniatura();
  const [clau, setClau] = useState(0);
  useEffect(() => {
    const t = window.setTimeout(() => setClau((k) => k + 1), 300);
    return () => window.clearTimeout(t);
  }, [tQuiet]);
  return (
    <div className="p-10 grid grid-cols-2 gap-x-8 gap-y-10">
      {TRANSICIO_IDS.filter((id) => TRANSICIONS[id].fase === "mvp").map((id) => (
        <Tessela key={id} nom={TRANSICIONS[id].nom} aspecte={`${w} / ${h}`} onClick={() => ops.aplicaTransicio(id)} drag={{ mime: MIME_TRANSICIO, dades: { tipus: id } }}>
          <MiniaturaTransicio id={id} dep={clau} />
        </Tessela>
      ))}
    </div>
  );
}

export function GaleriaGrafics() {
  const { projecte, format } = useEditor();
  const ops = useOperacions();
  const regidors = projecte.context.regidors;
  return (
    <div className="pb-10">
      <h3 className="px-10 pt-10 pb-6 text-[11px] font-semibold text-studio-text-2">Text</h3>
      <div className="px-10 grid grid-cols-2 gap-x-8 gap-y-10">
        {PRESETS_TEXT.map((p) => {
          const c = clipTextPreset(p.id, 0, format);
          return (
            <Tessela key={p.id} nom={p.nom} aspecte="16 / 9" onClick={() => ops.afegeixText(p.id)} drag={{ mime: MIME_GRAFIC, dades: { tipus: "text", preset: p.id } satisfies DragGrafic }}>
              <span className="absolute inset-0 flex items-center justify-center bg-[#3a3a3a] overflow-hidden">
                <span style={{ ...estilTextCss(c.estil, 0.16), whiteSpace: "nowrap" }}>{c.text}</span>
              </span>
            </Tessela>
          );
        })}
      </div>
      {regidors.length > 0 && (
        <>
          <h3 className="px-10 pt-14 pb-6 text-[11px] font-semibold text-studio-text-2">Rètols</h3>
          <ul className="px-10 space-y-2">
            {regidors.map((r) => {
              const d: DragGrafic = { tipus: "retol", regidorId: r.id, nom: r.nom, linia2: [r.grup?.sigles ?? r.grup?.nom, r.carrec].filter(Boolean).join(" · "), color: r.grup?.color ?? "#94A3B8" };
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    draggable
                    onDragStart={(ev) => ev.dataTransfer.setData(MIME_GRAFIC, JSON.stringify(d))}
                    onClick={() => ops.afegeixRetol(d)}
                    className={`w-full h-28 px-6 flex items-center gap-8 rounded-[4px] hover:bg-studio-4 text-left ${FOCUS}`}
                  >
                    <span className="w-2 h-14 rounded-[1px]" style={{ background: d.color }} aria-hidden />
                    <span className="flex-1 min-w-0 truncate text-[12px] text-studio-text">{r.nom}</span>
                    <span className="text-[11px] text-studio-text-3 truncate max-w-[96px]">{d.linia2}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <h3 className="px-10 pt-14 pb-6 text-[11px] font-semibold text-studio-text-2" title={ATRIBUCIO_ADHESIUS}>
        Adhesius
      </h3>
      <div className="px-10 grid grid-cols-6 gap-4">
        {ADHESIUS.filter((a) => a.tipus === "emoji").map((a) => (
          <button
            key={a.id}
            type="button"
            title={a.nom}
            aria-label={`Adhesiu ${a.nom}`}
            draggable
            onDragStart={(ev) => ev.dataTransfer.setData(MIME_GRAFIC, JSON.stringify({ tipus: "adhesiu", emoji: a.emoji ?? "" } satisfies DragGrafic))}
            onClick={() => ops.afegeixAdhesiu(a.emoji!)}
            className={`aspect-square rounded-[4px] flex items-center justify-center text-[20px] hover:bg-studio-4 ${FOCUS}`}
          >
            {a.emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
