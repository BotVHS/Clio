"use client";

/**
 * Manipulació directa al visor (capa del registre «p8.transforma»): clic o toc
 * sobre qualsevol element visible (clips de vídeo i imatge, PiP, adhesius,
 * formes, gràfics de dades, textos, rètols, subtítols i logo) el selecciona i
 * el mou; caixa de selecció amb nanses a cantonades i vores (Maj: proporció o
 * llibertat segons el tipus; Alt: des del centre), nansa de rotació, guies i
 * imantació (zona segura, centre i altres elements; Ctrl/⌘ la desactiva),
 * fletxes del teclat (Maj ×10) i, al mòbil, pinça de dos dits per escalar i
 * girar l'element seleccionat. La lògica és pura: lib/altaveu/accions/transformacio.ts.
 *
 * Rendiment (docs/altaveu/rendiment.md): durant el gest l'edició és
 * transitòria (`rep.setEdicio` + `edicioTransitoria`, un pas per fotograma amb
 * rAF) i l'editor NO es re-renderitza; en deixar anar es confirma amb un sol
 * `ed.canvia` (un pas de desfer per gest).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FORMATS } from "@/lib/altaveu/base";
import { trobaClip, type Edicio } from "@/lib/altaveu/edicio";
import type { CapaVisual, Escena } from "@/lib/altaveu/escena";
import {
  DIRECCIO_NANSA,
  aabbCaixa,
  aplicaCaixaVisor,
  capacitatsElement,
  clauElement,
  dinsCaixa,
  esNansaLateral,
  imantaMoviment,
  imantaRedimensio,
  modeElement,
  mouElementVisor,
  objectiusImantacio,
  pincaCaixa,
  redimensionaCaixa,
  rotaCaixa,
  textIndicador,
  valorsElement,
  type CaixaVisor,
  type CapacitatsElement,
  type CtxManipulacio,
  type ElementVisor,
  type GestVisor,
  type GuiesVisor,
  type ModeElement,
  type NansaVisor,
} from "@/lib/altaveu/accions/transformacio";
import { firmaGrafics } from "../../../motor/CapaGrafics";
import { useEditor, useEscena, type EditorCtxValue } from "../../EditorContext";
import { GuiesSegures } from "../Nanses";
import { edicioTransitoria, seleccioVisor, useMagatzem } from "./estat";

/** Llindar d'imantació (px de pantalla) i d'inici d'arrossegament */
const IMANT_PX = 6;
const LLINDAR_ARROSSEGA_PX = 3;
export const ID_PANELL_DISPOSICIO = "p8.disposicio";

type Punt = { x: number; y: number };

interface Candidat {
  el: ElementVisor;
  caixa: CaixaVisor;
}

interface Gest {
  tipus: GestVisor | "pinca";
  el: ElementVisor;
  mode: ModeElement;
  cap: CapacitatsElement;
  nansa: NansaVisor | null;
  c0: CaixaVisor;
  p0: Punt;
  snapshot: Edicio;
  ctx: CtxManipulacio;
  guies: GuiesVisor;
  /** pinça: posicions inicials dels dos dits (px de sortida) */
  a?: [number, number];
  mogut: boolean;
  pendent: { c1: CaixaVisor; guiaV: number | null; guiaH: number | null } | null;
  ultim: { e: Edicio; c1: CaixaVisor } | null;
}

interface Vista {
  caixa: CaixaVisor;
  guiaV: number | null;
  guiaH: number | null;
  text: string;
}

// ─── Caixes dels elements (escena + DOM de la capa de gràfics) ────────────────

function capaDe(es: Escena, id: string): CapaVisual | null {
  const pr = es.principal;
  if (pr.tipus === "simple" && pr.capa.clipId === id) return pr.capa;
  if (pr.tipus === "transicio") {
    if (pr.b.clipId === id) return pr.b;
    if (pr.a.clipId === id) return pr.a;
  }
  return es.superposicions.find((c) => c.clipId === id) ?? null;
}

const deDesti = (d: CapaVisual["desti"]): CaixaVisor => ({ cx: d.cx, cy: d.cy, w: d.w, h: d.h, rot: d.rotacio });

function nodeGrafic(frame: HTMLElement, id: string): HTMLElement | null {
  return frame.querySelector<HTMLElement>(`[data-clip="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id}"]`);
}

/** Caixa sense rotació d'un node del DOM (rètols i subtítols), px de sortida */
function caixaRect(n: HTMLElement, frame: HTMLElement, k: number): CaixaVisor {
  const f = frame.getBoundingClientRect();
  const r = n.getBoundingClientRect();
  return { cx: (r.left - f.left + r.width / 2) / k, cy: (r.top - f.top + r.height / 2) / k, w: r.width / k, h: r.height / k, rot: 0 };
}

/** Caixa girada d'un text (centrat a left/top amb translate(-50%, -50%) rotate scale) */
function caixaText(n: HTMLElement, k: number, escala: number, rot: number): CaixaVisor {
  return { cx: n.offsetLeft / k, cy: n.offsetTop / k, w: (n.offsetWidth * escala) / k, h: (n.offsetHeight * escala) / k, rot };
}

function caixaDe(el: ElementVisor, es: Escena, frame: HTMLElement | null, k: number): CaixaVisor | null {
  if (el.tipus === "logo") return es.logo ? deDesti(es.logo.desti) : null;
  if (el.tipus === "subtitols") {
    const n = es.subtitol && frame ? nodeGrafic(frame, "subtitols") : null;
    return n ? caixaRect(n, frame!, k) : null;
  }
  const cv = capaDe(es, el.clipId);
  if (cv) return cv.font.tipus === "ajust" ? null : deDesti(cv.desti);
  const g = es.grafics.find((x) => x.clip.id === el.clipId);
  const n = g && frame ? nodeGrafic(frame, el.clipId) : null;
  if (!g || !n) return null;
  return g.clip.tipus === "text" ? caixaText(n, k, g.estat.escala, g.estat.rotacio) : caixaRect(n, frame!, k);
}

/** Elements que es poden tocar, del de dalt de tot al de sota */
function candidats(es: Escena, frame: HTMLElement, k: number): Candidat[] {
  const out: Candidat[] = [];
  const afegeix = (el: ElementVisor) => {
    const c = caixaDe(el, es, frame, k);
    if (c && c.w > 0 && c.h > 0) out.push({ el, caixa: c });
  };
  if (es.subtitol) afegeix({ tipus: "subtitols" });
  for (const g of [...es.grafics].reverse()) afegeix({ tipus: "clip", clipId: g.clip.id });
  if (es.logo) afegeix({ tipus: "logo" });
  for (const cv of [...es.superposicions].reverse()) if (cv.font.tipus !== "ajust") afegeix({ tipus: "clip", clipId: cv.clipId });
  if (es.principal.tipus === "simple") afegeix({ tipus: "clip", clipId: es.principal.capa.clipId });
  else if (es.principal.tipus === "transicio") afegeix({ tipus: "clip", clipId: es.principal.b.clipId });
  return out;
}

const igualCaixa = (a: CaixaVisor | null, b: CaixaVisor | null) =>
  a === b || (!!a && !!b && Math.abs(a.cx - b.cx) < 0.01 && Math.abs(a.cy - b.cy) < 0.01 && Math.abs(a.w - b.w) < 0.01 && Math.abs(a.h - b.h) < 0.01 && Math.abs(a.rot - b.rot) < 0.01);

/** Element seleccionat (clip únic, o subtítols/logo amb la selecció de clips buida) */
export function useElementVisor(c: Pick<EditorCtxValue, "seleccio" | "pestanya">): ElementVisor | null {
  const pseudo = useMagatzem(seleccioVisor);
  if (c.seleccio.length === 1) return { tipus: "clip", clipId: c.seleccio[0] };
  if (c.seleccio.length > 0) return null;
  if (pseudo === "logo") return { tipus: "logo" };
  if (pseudo === "subtitols" || c.pestanya === "subtitols") return { tipus: "subtitols" };
  return null;
}

function nomElement(e: Edicio, el: ElementVisor): string {
  if (el.tipus === "subtitols") return "Subtítols";
  if (el.tipus === "logo") return "Logo";
  const c = trobaClip(e, el.clipId)?.clip;
  if (!c) return "Element";
  if (c.tipus === "text") return `Text «${c.text.slice(0, 40)}»`;
  if (c.tipus === "retol") return `Rètol «${c.nom.slice(0, 40)}»`;
  return c.nom || c.tipus;
}

function cursorNansa(n: NansaVisor, rot: number): string {
  const [ux, uy] = DIRECCIO_NANSA[n];
  const a = (((Math.atan2(uy, ux) * 180) / Math.PI + rot) % 180 + 180) % 180;
  const cursors = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
  return cursors[Math.round(a / 45) % 4];
}

function etiquetaGest(g: Gest): string {
  if (g.tipus === "rota") return "Gira";
  if (g.tipus === "pinca") return "Transforma";
  if (g.tipus === "mou") return g.mode === "encaix" ? "Reenquadra" : g.el.tipus === "subtitols" ? "Posició dels subtítols" : "Mou";
  if (g.mode === "encaix") return "Zoom";
  if (g.mode === "text" || g.mode === "subtitols") return esNansaLateral(g.nansa) ? "Amplada del text" : "Mida del text";
  return "Escala";
}

/** Context de la manipulació d'un element: format, capçal, marca i encaix de la principal (escena actual) */
export function ctxManipulacioDe(c: Pick<EditorCtxValue, "e" | "rep" | "format" | "metes" | "projecte">, x: ElementVisor): CtxManipulacio {
  let encaix: CtxManipulacio["encaix"] = null;
  const es = c.rep.escena;
  if (x.tipus === "clip" && es) {
    const cv = capaDe(es, x.clipId);
    const cl = trobaClip(c.e, x.clipId)?.clip;
    if (cv && cv.font.tipus !== "color" && cl) {
      const meta = "recursId" in cl && cl.recursId ? c.metes.get(cl.recursId) : null;
      encaix = { origenW: cv.origen.w, origenH: cv.origen.h, sw: meta?.amplada || cv.origen.w, sh: meta?.alcada || cv.origen.h };
    }
  }
  return { format: c.format, t: c.rep.t, marca: c.projecte.marca?.dades ?? null, encaix };
}

// ─── Capa ─────────────────────────────────────────────────────────────────────

export function CapaTransformacio({ k }: { k: number; w: number; h: number }) {
  const c = useEditor();
  const { e, ed, rep, format, seleccio, selecciona, setPestanya, mobil } = c;
  const arrel = useRef<HTMLDivElement>(null);
  const el = useElementVisor(c);
  const clau = el ? clauElement(el) : null;
  const F = FORMATS[format];

  // Re-render només quan canvia la caixa de l'element seleccionat (no a cada fotograma)
  const firma = useCallback(
    (es: Escena | null) => {
      if (!es || !clau) return "";
      if (clau === "subtitols") return `${es.format}|${es.subtitol?.linia.id ?? ""}|${es.subtitol?.linia.text ?? ""}`;
      if (clau === "logo") return es.logo ? `${es.format}|${es.logo.desti.cx},${es.logo.desti.cy},${es.logo.desti.w},${es.logo.desti.h}` : "-";
      const cv = capaDe(es, clau);
      if (cv) return `${es.format}|${cv.desti.cx},${cv.desti.cy},${cv.desti.w},${cv.desti.h},${cv.desti.rotacio}`;
      const g = es.grafics.find((x) => x.clip.id === clau);
      return g ? firmaGrafics({ ...es, grafics: [g], subtitol: null, barra: null }) : "-";
    },
    [clau],
  );
  const escena = useEscena(rep, firma);

  const gest = useRef<Gest | null>(null);
  const raf = useRef<number | null>(null);
  const punters = useRef(new Map<number, Punt>());
  const [vista, setVista] = useState<Vista | null>(null);
  const [caixaSel, setCaixaSel] = useState<CaixaVisor | null>(null);

  const frame = () => arrel.current?.parentElement ?? null;

  // Caixa de l'element seleccionat: es mesura després de pintar la capa de gràfics.
  // Sense dependències a propòsit (el DOM de CapaGrafics pot canviar en qualsevol
  // render); només es fa setState si la caixa canvia, així que no hi ha bucle.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    if (gest.current) return;
    const cx = el && escena ? caixaDe(el, escena, frame(), k) : null;
    setCaixaSel((p) => (igualCaixa(p, cx) ? p : cx));
  });

  // Les fonts web poden canviar la mida dels textos després de pintar-los
  useEffect(() => {
    const fr = frame();
    if (!el || el.tipus === "logo" || !fr || typeof ResizeObserver === "undefined") return;
    const n = nodeGrafic(fr, el.tipus === "subtitols" ? "subtitols" : el.clipId);
    if (!n) return;
    const ro = new ResizeObserver(() => {
      const es = rep.escena;
      if (!gest.current && es) setCaixaSel((p) => {
        const cx = caixaDe(el, es, frame(), k);
        return igualCaixa(p, cx) ? p : cx;
      });
    });
    ro.observe(n);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clau, escena, k, rep]);

  // L'edició transitòria es descarta quan l'editor ja té la confirmada
  useEffect(() => {
    if (!gest.current) edicioTransitoria.set(null);
  }, [e]);

  // Seleccionar un clip (a la línia de temps o aquí) treu la selecció de subtítols/logo
  useEffect(() => {
    if (seleccio.length > 0) seleccioVisor.set(null);
  }, [seleccio]);

  useEffect(
    () => () => {
      if (raf.current != null) cancelAnimationFrame(raf.current);
      edicioTransitoria.set(null);
    },
    [],
  );

  const aSortida = (ev: { clientX: number; clientY: number }): Punt => {
    const r = frame()?.getBoundingClientRect();
    return r ? { x: (ev.clientX - r.left) / k, y: (ev.clientY - r.top) / k } : { x: 0, y: 0 };
  };

  const ctxDe = (x: ElementVisor): CtxManipulacio => ctxManipulacioDe(c, x);

  const seleccionaElement = (x: ElementVisor, alterna: boolean) => {
    if (x.tipus === "clip") {
      seleccioVisor.set(null);
      selecciona([x.clipId], alterna ? "alterna" : "substitueix");
      return;
    }
    selecciona([]);
    seleccioVisor.set(x.tipus);
    setPestanya(x.tipus === "subtitols" ? "subtitols" : ID_PANELL_DISPOSICIO);
  };

  const iniciaGest = (tipus: Gest["tipus"], x: ElementVisor, c0: CaixaVisor, p0: Punt, nansa: NansaVisor | null, altres: CaixaVisor[]) => {
    const ctx = ctxDe(x);
    const mode = modeElement(e, x, format, { fontEncaix: !!ctx.encaix });
    if (mode === "cap") return false;
    gest.current = { tipus, el: x, mode, cap: capacitatsElement(mode), nansa, c0, p0, snapshot: e, ctx, guies: objectiusImantacio(format, altres), mogut: false, pendent: null, ultim: null };
    return true;
  };

  const buida = () => {
    const g = gest.current;
    raf.current = null;
    if (!g || !g.pendent) return;
    const { c1, guiaV, guiaH } = g.pendent;
    g.pendent = null;
    const nova = aplicaCaixaVisor(g.snapshot, g.el, { c0: g.c0, c1, nansa: g.nansa }, g.ctx);
    g.ultim = { e: nova, c1 };
    rep.setEdicio(nova);
    edicioTransitoria.set(nova);
    const v = valorsElement(nova, g.el, g.ctx);
    const tipusText: GestVisor = g.tipus === "pinca" ? "escala" : g.tipus;
    setVista({ caixa: c1, guiaV, guiaH, text: v ? textIndicador(g.mode, v, tipusText, format, g.nansa) : "" });
  };

  const programa = (c1: CaixaVisor, guiaV: number | null = null, guiaH: number | null = null) => {
    const g = gest.current;
    if (!g) return;
    g.pendent = { c1, guiaV, guiaH };
    if (raf.current == null) raf.current = requestAnimationFrame(buida);
  };

  const acaba = (confirma: boolean) => {
    const g = gest.current;
    if (!g) return;
    if (raf.current != null) {
      cancelAnimationFrame(raf.current);
      buida();
    }
    gest.current = null;
    setVista(null);
    if (!g.ultim) return;
    if (confirma && g.ultim.e !== g.snapshot) {
      const { el: x, c0, nansa, ctx, snapshot } = g;
      const { e: nova, c1 } = g.ultim;
      setCaixaSel(c1);
      ed.canvia(etiquetaGest(g), (actual) => (actual === snapshot ? nova : aplicaCaixaVisor(actual, x, { c0, c1, nansa }, ctx)), `visor:${clauElement(x)}:${g.tipus}`);
      ed.tancaGrup();
    } else {
      rep.setEdicio(e);
      edicioTransitoria.set(null);
    }
  };

  const onPointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.stopPropagation();
    const p = aSortida(ev);
    punters.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    arrel.current?.setPointerCapture?.(ev.pointerId);
    // Pinça (mòbil): dos dits sobre el visor escalen i giren l'element seleccionat
    if (punters.current.size === 2) {
      const g = gest.current;
      const base = g?.el ?? el;
      const c0 = g ? g.c0 : caixaSel;
      if (!base || !c0) return;
      if (g?.ultim) {
        rep.setEdicio(g.snapshot);
        edicioTransitoria.set(null);
      }
      if (raf.current != null) cancelAnimationFrame(raf.current);
      raf.current = null;
      gest.current = null;
      const fr = frame()?.getBoundingClientRect();
      const [d1, d2] = Array.from(punters.current.values());
      if (!fr) return;
      // p0 = primer dit, a = segon dit (px de sortida)
      if (!iniciaGest("pinca", base, c0, { x: (d1.x - fr.left) / k, y: (d1.y - fr.top) / k }, null, [])) return;
      const nou = gest.current as Gest | null;
      if (nou) {
        nou.a = [(d2.x - fr.left) / k, (d2.y - fr.top) / k];
        nou.mogut = true;
      }
      return;
    }
    if (punters.current.size > 2) return;
    ev.preventDefault();
    arrel.current?.focus({ preventScroll: true });
    const es = rep.escena;
    const fr = frame();
    if (!es || !fr) return;
    const llista = candidats(es, fr, k);
    const nansa = (ev.target as HTMLElement).closest<HTMLElement>("[data-nansa]")?.dataset.nansa as NansaVisor | "rota" | undefined;
    const altres = (x: ElementVisor) => llista.filter((q) => clauElement(q.el) !== clauElement(x) && !(q.caixa.w >= F.w * 0.98 && q.caixa.h >= F.h * 0.98)).map((q) => q.caixa);
    if (nansa && el && caixaSel) {
      iniciaGest(nansa === "rota" ? "rota" : "escala", el, caixaSel, p, nansa === "rota" ? null : nansa, altres(el));
      return;
    }
    // L'element seleccionat té prioritat (encara que n'hi hagi un altre a sobre)
    if (el && caixaSel && dinsCaixa(caixaSel, p.x, p.y, 4 / k) && !ev.shiftKey) {
      iniciaGest("mou", el, caixaSel, p, null, altres(el));
      return;
    }
    const tocat = llista.find((q) => dinsCaixa(q.caixa, p.x, p.y));
    if (!tocat) {
      selecciona([]);
      seleccioVisor.set(null);
      return;
    }
    seleccionaElement(tocat.el, ev.shiftKey);
    if (!ev.shiftKey) {
      setCaixaSel(tocat.caixa);
      iniciaGest("mou", tocat.el, tocat.caixa, p, null, altres(tocat.el));
    }
  };

  const onPointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!punters.current.has(ev.pointerId)) return;
    ev.stopPropagation();
    punters.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const g = gest.current;
    if (!g) return;
    if (g.tipus === "pinca") {
      if (punters.current.size < 2 || !g.a) return;
      const fr = frame()?.getBoundingClientRect();
      if (!fr) return;
      const [d1, d2] = Array.from(punters.current.values());
      const b1 = { x: (d1.x - fr.left) / k, y: (d1.y - fr.top) / k };
      const b2 = { x: (d2.x - fr.left) / k, y: (d2.y - fr.top) / k };
      programa(pincaCaixa(g.c0, g.p0, { x: g.a[0], y: g.a[1] }, b1, b2, { rota: g.cap.rota }));
      return;
    }
    const p = aSortida(ev);
    const dx = p.x - g.p0.x;
    const dy = p.y - g.p0.y;
    if (!g.mogut && Math.hypot(dx, dy) * k < LLINDAR_ARROSSEGA_PX) return;
    g.mogut = true;
    const imanta = g.cap.imanta && !(ev.ctrlKey || ev.metaKey);
    const llindar = IMANT_PX / k;
    if (g.tipus === "mou") {
      const c1 = { ...g.c0, cx: g.c0.cx + dx, cy: g.c0.cy + dy };
      if (!imanta) return programa(c1);
      const im = imantaMoviment(c1, g.guies, llindar);
      return programa(im.caixa, im.guiaV, im.guiaH);
    }
    if (g.tipus === "rota") return programa(rotaCaixa(g.c0, g.p0, p, ev.shiftKey ? 15 : undefined));
    if (!g.nansa) return;
    // Textos i subtítols: les vores laterals només canvien l'amplada màxima
    const lateralText = (g.mode === "text" || g.mode === "subtitols") && esNansaLateral(g.nansa);
    const proporcio = lateralText ? false : g.cap.potLliure ? g.cap.proporcio !== ev.shiftKey : g.cap.proporcio;
    const c1 = redimensionaCaixa(g.c0, g.nansa, dx, dy, { proporcio, desDelCentre: ev.altKey, min: 8 });
    if (!imanta || proporcio) return programa(c1);
    const im = imantaRedimensio(c1, g.nansa, g.guies, llindar, ev.altKey);
    programa(im.caixa, im.guiaV, im.guiaH);
  };

  const onPointerUp = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!punters.current.has(ev.pointerId)) return;
    ev.stopPropagation();
    punters.current.delete(ev.pointerId);
    const g = gest.current;
    if (!g) return;
    if (ev.type === "pointercancel") return acaba(false);
    acaba(true);
  };

  const onKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === "Escape" && gest.current) {
      ev.stopPropagation();
      acaba(false);
      return;
    }
    if (!el || gest.current) return;
    const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dir[ev.key];
    if (!d || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    ev.preventDefault();
    ev.stopPropagation();
    const pas = ev.shiftKey ? 10 : 1;
    const ctx = ctxDe(el);
    ed.canvia("Mou amb les fletxes", (x) => mouElementVisor(x, el, d[0] * pas, d[1] * pas, ctx), `visor:${clauElement(el)}:fletxes`);
  };

  const onKeyUp = (ev: React.KeyboardEvent<HTMLDivElement>) => {
    if (ev.key.startsWith("Arrow")) ed.tancaGrup();
  };

  const onDoubleClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    const es = rep.escena;
    const fr = frame();
    if (!es || !fr) return;
    const p = aSortida(ev);
    const tocat = candidats(es, fr, k).find((q) => dinsCaixa(q.caixa, p.x, p.y));
    if (tocat?.el.tipus === "clip" && trobaClip(e, tocat.el.clipId)?.clip.tipus === "text") window.dispatchEvent(new CustomEvent("altaveu:edita-text", { detail: tocat.el.clipId }));
  };

  const mode = el ? modeElement(e, el, format) : "cap";
  const caixa = vista?.caixa ?? caixaSel;
  const cap = capacitatsElement(mode);
  const arrossegant = !!vista;

  return (
    <div
      ref={arrel}
      tabIndex={-1}
      aria-label="Manipulació dels elements de la previsualització"
      className="absolute inset-0 touch-none select-none outline-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onLostPointerCapture={(ev) => {
        if (punters.current.has(ev.pointerId)) {
          punters.current.delete(ev.pointerId);
          if (gest.current && punters.current.size === 0) acaba(true);
        }
      }}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onDoubleClick={onDoubleClick}
    >
      {arrossegant && (
        <div className="absolute inset-0 pointer-events-none" aria-hidden>
          <GuiesSegures format={format} />
          {vista.guiaV != null && <div className="absolute inset-y-0 bg-accent" style={{ left: vista.guiaV * k, width: 1 }} />}
          {vista.guiaH != null && <div className="absolute inset-x-0 bg-accent" style={{ top: vista.guiaH * k, height: 1 }} />}
        </div>
      )}
      {el && caixa && mode !== "cap" && (
        <CaixaSeleccio caixa={caixa} k={k} cap={cap} mobil={mobil} nom={nomElement(e, el)} encaix={mode === "encaix"} />
      )}
      {vista?.text && caixa && (
        <Indicador text={vista.text} caixa={caixa} k={k} w={F.w * k} />
      )}
    </div>
  );
}

function CaixaSeleccio({ caixa, k, cap, mobil, nom, encaix }: { caixa: CaixaVisor; k: number; cap: CapacitatsElement; mobil: boolean; nom: string; encaix: boolean }) {
  // Àrea tàctil de les nanses ≥ 44 px al mòbil
  const area = mobil ? 44 : 20;
  const visual = mobil ? 14 : 9;
  const w = caixa.w * k;
  const h = caixa.h * k;
  const nanses = cap.nanses.filter((n) => {
    // Vores amagades si la caixa és massa petita (no tapen les cantonades)
    if (n === "e" || n === "o") return h >= area * 2;
    if (n === "n" || n === "s") return w >= area * 2;
    return true;
  });
  const distRot = mobil ? 44 : 28;
  return (
    <div
      className="absolute pointer-events-none"
      style={{ left: caixa.cx * k, top: caixa.cy * k, width: w, height: h, transform: `translate(-50%, -50%) rotate(${caixa.rot}deg)` }}
    >
      <div
        tabIndex={0}
        role="group"
        aria-label={`${nom} seleccionat. Arrossega per moure; fletxes: 1 px (Maj: 10 px)`}
        className={`absolute inset-0 border border-accent pointer-events-auto outline-none focus-visible:ring-2 focus-visible:ring-accent ${encaix ? "cursor-grab active:cursor-grabbing" : "cursor-move"}`}
        style={{ boxShadow: "0 0 0 1px rgba(0,0,0,0.35)" }}
      />
      {nanses.map((n) => {
        const [ux, uy] = DIRECCIO_NANSA[n];
        const cantonada = !!(ux && uy);
        return (
          <div
            key={n}
            data-nansa={n}
            className="absolute pointer-events-auto touch-none flex items-center justify-center"
            style={{ left: `${((ux + 1) / 2) * 100}%`, top: `${((uy + 1) / 2) * 100}%`, width: area, height: area, transform: "translate(-50%, -50%)", cursor: cursorNansa(n, caixa.rot) }}
            aria-hidden
          >
            <span className="block bg-white border border-accent" style={cantonada ? { width: visual, height: visual } : ux ? { width: Math.max(4, visual / 2), height: visual * 1.6 } : { width: visual * 1.6, height: Math.max(4, visual / 2) }} />
          </div>
        );
      })}
      {cap.rota && (
        <>
          <div className="absolute left-1/2 bg-accent" style={{ top: -distRot, height: distRot, width: 1 }} aria-hidden />
          <div
            data-nansa="rota"
            title="Gira (Maj: passos de 15°)"
            className="absolute left-1/2 pointer-events-auto touch-none flex items-center justify-center cursor-grab"
            style={{ top: -distRot, width: area, height: area, transform: "translate(-50%, -50%)" }}
            aria-hidden
          >
            <span className="block rounded-full bg-white border border-accent" style={{ width: visual + 2, height: visual + 2 }} />
          </div>
        </>
      )}
    </div>
  );
}

function Indicador({ text, caixa, k, w }: { text: string; caixa: CaixaVisor; k: number; w: number }) {
  const b = aabbCaixa(caixa);
  const top = b.y0 * k - 30 > 4 ? b.y0 * k - 30 : b.y1 * k + 8;
  const left = Math.min(w - 8, Math.max(8, caixa.cx * k));
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute pointer-events-none px-6 h-22 inline-flex items-center rounded-[4px] bg-black/80 text-white font-mono text-[11px] whitespace-nowrap"
      style={{ left, top, transform: "translateX(-50%)" }}
    >
      {text}
    </div>
  );
}
