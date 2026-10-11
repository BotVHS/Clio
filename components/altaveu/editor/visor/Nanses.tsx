"use client";

/**
 * Manipulació al visor del clip seleccionat (docs/altaveu/v2-pla.md §11.1):
 * caixa amb nanses d'escala a les cantonades, rotació a la nansa superior i
 * moviment arrossegant l'interior. Imantació al centre i a les zones segures
 * (línies d'1 px d'accent) i graella de terços només mentre s'arrossega.
 *
 * Pista principal amb encaix «retall»: moure = reenquadrar (encaix.cx/cy) i
 * escalar = zoom de l'encaix, com a la V1. La resta: transformació (x, y,
 * escala, rotació) amb auto-key si la propietat està animada.
 */

import { useEffect, useRef, useState } from "react";
import { canviaPropietat, actualitzaClip } from "@/lib/altaveu/accions-edicio";
import { ENQUADRE_DEFECTE, FORMATS, posicioRetolDefecte, type FormatClip } from "@/lib/altaveu/base";
import { trobaClip, type Clip, type EdicioV2 } from "@/lib/altaveu/edicio";
import type { CapaVisual, Escena } from "@/lib/altaveu/escena";
import { useEditor } from "../EditorContext";

interface Caixa {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
}

function capaDe(escena: Escena, id: string): CapaVisual | null {
  const pr = escena.principal;
  if (pr.tipus === "simple" && pr.capa.clipId === id) return pr.capa;
  if (pr.tipus === "transicio") {
    if (pr.a.clipId === id) return pr.a;
    if (pr.b.clipId === id) return pr.b;
  }
  return escena.superposicions.find((c) => c.clipId === id) ?? null;
}

/** Canvia x/y/escala/rotació respectant la sobreescriptura per format i els fotogrames clau */
export function mouTransform(e: EdicioV2, id: string, canvis: Partial<Record<"x" | "y" | "escala" | "rotacio", number>>, tRel: number, format: FormatClip): EdicioV2 {
  let out = e;
  for (const [prop, v] of Object.entries(canvis) as Array<["x" | "y" | "escala" | "rotacio", number]>) {
    const f = trobaClip(out, id);
    if (!f) return e;
    const c = f.clip as Clip & { transformPerFormat?: Partial<Record<FormatClip, Partial<Record<string, number>>>> };
    const animat = !!c.keyframes?.[prop]?.length;
    if (!animat && prop !== "rotacio" && c.transformPerFormat?.[format]?.[prop] != null) {
      out = actualitzaClip(out, id, (x) => {
        const xx = x as typeof c;
        xx.transformPerFormat = { ...xx.transformPerFormat, [format]: { ...xx.transformPerFormat?.[format], [prop]: v } };
      });
    } else out = canviaPropietat(out, id, prop, v, tRel);
  }
  return out;
}

const IMANT_PX = 6;

export function Nanses({ escena, k, frame }: { escena: Escena | null; k: number; frame: React.RefObject<HTMLDivElement> }) {
  const { e, ed, seleccio, format, rep, editable } = useEditor();
  const id = seleccio.length === 1 ? seleccio[0] : null;
  const [domCaixa, setDomCaixa] = useState<Caixa | null>(null);
  const [guies, setGuies] = useState<{ v: number | null; h: number | null; arrossegant: boolean }>({ v: null, h: null, arrossegant: false });
  const gest = useRef<null | { mode: "mou" | "escala" | "rota"; x0: number; y0: number; c0: Caixa; valors: Record<string, number>; tRel: number; snapshot: EdicioV2 }>(null);

  const f = id ? trobaClip(e, id) : null;
  const clip = f?.clip ?? null;
  const W = FORMATS[format].w;
  const H = FORMATS[format].h;
  const capa = escena && id ? capaDe(escena, id) : null;

  // Textos i rètols: la caixa es llegeix del DOM (CapaGrafics)
  useEffect(() => {
    if (!id || capa || !frame.current) {
      setDomCaixa(null);
      return;
    }
    const el = frame.current.querySelector<HTMLElement>(`[data-clip="${CSS.escape(id)}"]`);
    if (!el) {
      setDomCaixa(null);
      return;
    }
    const fr = frame.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setDomCaixa({ cx: r.left - fr.left + r.width / 2, cy: r.top - fr.top + r.height / 2, w: r.width, h: r.height, rot: 0 });
  }, [id, capa, escena, frame, k]);

  if (!id || !clip || !escena || !editable) return null;
  const caixa: Caixa | null = capa ? { cx: capa.desti.cx * k, cy: capa.desti.cy * k, w: capa.desti.w * k, h: capa.desti.h * k, rot: capa.desti.rotacio } : domCaixa;
  if (!caixa) return null;

  const esPrincipal = f!.pista.tipus === "video" && f!.pista.principal && !("ajust" in clip && clip.ajust);
  const encaix = esPrincipal && "encaix" in clip ? (clip.encaix?.[format] ?? ENQUADRE_DEFECTE) : null;
  const reenquadra = !!encaix && encaix.mode === "retall" && capa?.font.tipus !== "color";
  const teTransform = "transform" in clip && clip.tipus !== "retol";
  const potEscalar = reenquadra || (teTransform && clip.tipus !== "color");
  const potRotar = teTransform && !reenquadra && clip.tipus !== "color";

  const inicia = (mode: "mou" | "escala" | "rota", ev: React.PointerEvent) => {
    ev.stopPropagation();
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    const tRel = Math.max(0, rep.t - clip.inici);
    const valors: Record<string, number> = {};
    if (reenquadra && encaix) Object.assign(valors, { cx: encaix.cx, cy: encaix.cy, zoom: encaix.zoom });
    else if (clip.tipus === "retol") {
      const p = clip.posicio[format] ?? posicioRetolDefecte(format);
      Object.assign(valors, { x: p.x, y: p.y });
    } else if (teTransform) {
      const tr = (clip as { transform: { x: number; y: number; escala: number; rotacio: number } }).transform;
      const pf = (clip as { transformPerFormat?: Partial<Record<FormatClip, { x?: number; y?: number; escala?: number }>> }).transformPerFormat?.[format] ?? {};
      const val = (p: "x" | "y" | "escala" | "rotacio", base: number) => {
        const kfs = clip.keyframes?.[p];
        if (!kfs?.length) return base;
        let v = kfs[0].v;
        for (const kf of kfs) if (kf.t <= tRel) v = kf.v;
        return v;
      };
      Object.assign(valors, { x: val("x", pf.x ?? tr.x), y: val("y", pf.y ?? tr.y), escala: val("escala", pf.escala ?? tr.escala), rotacio: val("rotacio", tr.rotacio) });
    }
    gest.current = { mode, x0: ev.clientX, y0: ev.clientY, c0: caixa, valors, tRel, snapshot: e };
    setGuies({ v: null, h: null, arrossegant: true });
  };

  const mou = (ev: React.PointerEvent) => {
    const g = gest.current;
    if (!g) return;
    const dx = ev.clientX - g.x0;
    const dy = ev.clientY - g.y0;
    const etiqueta = g.mode === "mou" ? "Mou" : g.mode === "escala" ? "Escala" : "Gira";
    const clau = `nansa:${id}:${g.mode}`;
    if (g.mode === "mou") {
      if (reenquadra) {
        const cap = capa!;
        const srcW = cap.origen.w;
        const kSrc = srcW / (W * k);
        const meta = "recursId" in clip && clip.recursId ? rep.escena && null : null;
        void meta;
        const sw = cap.origen.w / Math.max(0.0001, 1 / Math.max(1, g.valors.zoom));
        const cx = Math.min(1, Math.max(0, g.valors.cx - (dx * kSrc) / Math.max(1, sw)));
        const shH = cap.origen.h / Math.max(0.0001, 1 / Math.max(1, g.valors.zoom));
        const cy = Math.min(1, Math.max(0, g.valors.cy - (dy * (cap.origen.h / (H * k))) / Math.max(1, shH)));
        ed.canvia(
          "Reenquadra",
          () =>
            actualitzaClip(g.snapshot, id, (c) => {
              if (!("encaix" in c)) return;
              const enc = c.encaix?.[format] ?? { ...ENQUADRE_DEFECTE };
              c.encaix = { ...c.encaix, [format]: { ...enc, cx, cy } };
            }),
          clau,
        );
        return;
      }
      let nx = g.valors.x + dx / (W * k);
      let ny = g.valors.y + dy / (H * k);
      let gv: number | null = null;
      let gh: number | null = null;
      if (clip.tipus !== "retol") {
        const cxv = nx * W * k;
        const cyv = ny * H * k;
        if (Math.abs(cxv - (W * k) / 2) < IMANT_PX) {
          nx = 0.5;
          gv = 0.5;
        }
        if (Math.abs(cyv - (H * k) / 2) < IMANT_PX) {
          ny = 0.5;
          gh = 0.5;
        }
      } else {
        const safe = FORMATS[format].safe;
        if (Math.abs((nx - safe.esquerra) * W * k) < IMANT_PX) {
          nx = safe.esquerra;
          gv = safe.esquerra;
        }
        if (Math.abs((ny - (1 - safe.baix)) * H * k) < IMANT_PX) {
          ny = 1 - safe.baix;
          gh = 1 - safe.baix;
        }
      }
      setGuies({ v: gv, h: gh, arrossegant: true });
      if (clip.tipus === "retol") {
        ed.canvia(
          etiqueta,
          () =>
            actualitzaClip(g.snapshot, id, (c) => {
              if (c.tipus === "retol") c.posicio = { ...c.posicio, [format]: { x: Math.round(nx * 1000) / 1000, y: Math.round(ny * 1000) / 1000 } };
            }),
          clau,
        );
      } else ed.canvia(etiqueta, () => mouTransform(g.snapshot, id, { x: Math.round(nx * 1000) / 1000, y: Math.round(ny * 1000) / 1000 }, g.tRel, format), clau);
      return;
    }
    const fr = frame.current?.getBoundingClientRect();
    if (!fr) return;
    const cxp = fr.left + g.c0.cx;
    const cyp = fr.top + g.c0.cy;
    if (g.mode === "escala") {
      const d0 = Math.hypot(g.x0 - cxp, g.y0 - cyp);
      const d1 = Math.hypot(ev.clientX - cxp, ev.clientY - cyp);
      const r = d0 > 1 ? d1 / d0 : 1;
      if (reenquadra) {
        // Escalar la caixa cap enfora = més zoom
        const zoom = Math.min(3, Math.max(1, g.valors.zoom * r));
        ed.canvia(
          "Zoom",
          () =>
            actualitzaClip(g.snapshot, id, (c) => {
              if (!("encaix" in c)) return;
              const enc = c.encaix?.[format] ?? { ...ENQUADRE_DEFECTE };
              c.encaix = { ...c.encaix, [format]: { ...enc, zoom: Math.round(zoom * 100) / 100 } };
            }),
          clau,
        );
      } else {
        const escala = Math.min(8, Math.max(0.05, g.valors.escala * r));
        ed.canvia(etiqueta, () => mouTransform(g.snapshot, id, { escala: Math.round(escala * 1000) / 1000 }, g.tRel, format), clau);
      }
      return;
    }
    const a0 = Math.atan2(g.y0 - cyp, g.x0 - cxp);
    const a1 = Math.atan2(ev.clientY - cyp, ev.clientX - cxp);
    let rot = g.valors.rotacio + ((a1 - a0) * 180) / Math.PI;
    if (ev.shiftKey) rot = Math.round(rot / 15) * 15;
    ed.canvia(etiqueta, () => mouTransform(g.snapshot, id, { rotacio: Math.round(rot * 10) / 10 }, g.tRel, format), clau);
  };

  const acaba = () => {
    if (!gest.current) return;
    gest.current = null;
    ed.tancaGrup();
    setGuies({ v: null, h: null, arrossegant: false });
  };

  const handle = "absolute w-8 h-8 bg-white border border-accent";
  return (
    <>
      {guies.arrossegant && (
        <div className="absolute inset-0 pointer-events-none" aria-hidden>
          <div className="absolute inset-y-0 left-1/3 w-1 bg-white/15" />
          <div className="absolute inset-y-0 left-2/3 w-1 bg-white/15" />
          <div className="absolute inset-x-0 top-1/3 h-1 bg-white/15" />
          <div className="absolute inset-x-0 top-2/3 h-1 bg-white/15" />
          {guies.v != null && <div className="absolute inset-y-0 w-1 bg-accent" style={{ left: `${guies.v * 100}%` }} />}
          {guies.h != null && <div className="absolute inset-x-0 h-1 bg-accent" style={{ top: `${guies.h * 100}%` }} />}
        </div>
      )}
      <div
        className="absolute pointer-events-none"
        style={{ left: caixa.cx, top: caixa.cy, width: caixa.w, height: caixa.h, transform: `translate(-50%, -50%) rotate(${caixa.rot}deg)` }}
      >
        <div
          className={`absolute inset-0 border border-accent pointer-events-auto touch-none ${reenquadra ? "cursor-grab active:cursor-grabbing" : "cursor-move"}`}
          onPointerDown={(ev) => inicia("mou", ev)}
          onPointerMove={mou}
          onPointerUp={acaba}
          onPointerCancel={acaba}
          onDoubleClick={() => {
            if (clip.tipus === "text") window.dispatchEvent(new CustomEvent("altaveu:edita-text", { detail: clip.id }));
          }}
          title={reenquadra ? "Arrossega per reenquadrar" : undefined}
        />
        {potEscalar &&
          (["-left-4 -top-4 cursor-nwse-resize", "-right-4 -top-4 cursor-nesw-resize", "-left-4 -bottom-4 cursor-nesw-resize", "-right-4 -bottom-4 cursor-nwse-resize"] as const).map((pos) => (
            <div key={pos} className={`${handle} ${pos} pointer-events-auto touch-none`} onPointerDown={(ev) => inicia("escala", ev)} onPointerMove={mou} onPointerUp={acaba} onPointerCancel={acaba} />
          ))}
        {potRotar && (
          <>
            <div className="absolute left-1/2 -top-20 w-1 h-16 bg-accent" aria-hidden />
            <div
              className="absolute left-1/2 -top-24 -ml-4 w-8 h-8 rounded-full bg-white border border-accent pointer-events-auto touch-none cursor-grab"
              title="Gira (Maj: passos de 15°)"
              onPointerDown={(ev) => inicia("rota", ev)}
              onPointerMove={mou}
              onPointerUp={acaba}
              onPointerCancel={acaba}
            />
          </>
        )}
      </div>
    </>
  );
}

/** Guies de zones segures del format */
export function GuiesSegures({ format }: { format: FormatClip }) {
  const s = FORMATS[format].safe;
  return (
    <div
      className="absolute pointer-events-none border border-dashed border-white/30"
      style={{ left: `${s.esquerra * 100}%`, right: `${s.dreta * 100}%`, top: `${s.dalt * 100}%`, bottom: `${s.baix * 100}%` }}
      aria-hidden
    />
  );
}
