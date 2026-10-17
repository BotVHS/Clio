"use client";

/**
 * Pan i zoom del mapa SVG sense llibreries (pointer events, roda, pinça, doble toc).
 *
 * La transformació viu en una ref i s'aplica directament a l'atribut `transform` del
 * <g> arrel dins un requestAnimationFrame: moure el mapa NO re-renderitza React. Quan
 * el moviment s'atura (~140 ms), es notifica `onAssentat` (etiquetes, subvista de BCN…).
 */

import { useCallback, useEffect, useRef } from "react";
import { ajustaBbox, zoomAlPunt, type Bbox, type Transformacio } from "@/lib/atles-geo";

export interface OpcionsPanZoom {
  /** Bbox del contingut (unitats del mapa) per a la vista general */
  contingut: Bbox;
  /** Límits del zoom relatius a la vista general */
  minRel?: number;
  maxRel?: number;
  /** Marge (px) de la vista general */
  marge?: number;
  /** Clic sense arrossegar: element de sota i posició en px dins el contenidor */
  onClic?: (target: Element | null, px: number, py: number, e: PointerEvent) => void;
  /** Cada frame (minimapa) */
  onCanvi?: (t: Transformacio, w: number, h: number) => void;
  /** Quan el moviment s'atura */
  onAssentat?: (t: Transformacio, w: number, h: number) => void;
}

export interface ControlPanZoom {
  /** Transformació actual (no reactiva) */
  t: React.MutableRefObject<Transformacio>;
  /** k de la vista general (per calcular el zoom relatiu) */
  kInicial: React.MutableRefObject<number>;
  mida: React.MutableRefObject<{ w: number; h: number }>;
  zoom: (factor: number, px?: number, py?: number) => void;
  desplaca: (dx: number, dy: number) => void;
  /** Vola fins a un bbox (unitats del mapa). `maxRel` limita l'apropament */
  /** `padBaix`: px inferiors tapats (p. ex. full inferior en mòbil) que no compten com a àrea visible */
  animaA: (bb: Bbox, opts?: { maxRel?: number; marge?: number; padBaix?: number }) => void;
  /** Centra un punt del mapa mantenint el zoom */
  centraA: (mx: number, my: number) => void;
  reinicia: () => void;
}

const reduirMoviment = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function usePanZoom(contenidor: React.RefObject<HTMLElement>, grup: React.RefObject<SVGGElement>, o: OpcionsPanZoom): ControlPanZoom {
  const t = useRef<Transformacio>({ k: 1, x: 0, y: 0 });
  const kInicial = useRef(1);
  const mida = useRef({ w: 0, h: 0 });
  const opts = useRef(o);
  opts.current = o;
  const raf = useRef<number | null>(null);
  const anim = useRef<number | null>(null);
  const timerAssentat = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tocat = useRef(false);

  const limita = useCallback((n: Transformacio): Transformacio => {
    const { w, h } = mida.current;
    const { contingut, minRel = 0.8, maxRel = 80 } = opts.current;
    const k = Math.min(kInicial.current * maxRel, Math.max(kInicial.current * minRel, n.k));
    let { x, y } = n;
    if (k !== n.k) {
      // Si s'ha limitat el zoom, conserva el punt del mapa que hi havia al centre
      const cx = (w / 2 - n.x) / n.k;
      const cy = (h / 2 - n.y) / n.k;
      x = w / 2 - cx * k;
      y = h / 2 - cy * k;
    }
    // El contingut sempre ha de quedar parcialment visible (marge de 80 px)
    const m = Math.min(80, w / 3, h / 3);
    const x0 = contingut[0] * k + x;
    const x1 = contingut[2] * k + x;
    const y0 = contingut[1] * k + y;
    const y1 = contingut[3] * k + y;
    if (x1 < m) x += m - x1;
    if (x0 > w - m) x -= x0 - (w - m);
    if (y1 < m) y += m - y1;
    if (y0 > h - m) y -= y0 - (h - m);
    return { k, x, y };
  }, []);

  const pinta = useCallback(() => {
    raf.current = null;
    const g = grup.current;
    const tt = t.current;
    if (g) g.setAttribute("transform", `translate(${tt.x.toFixed(2)},${tt.y.toFixed(2)}) scale(${tt.k.toFixed(5)})`);
    opts.current.onCanvi?.(tt, mida.current.w, mida.current.h);
    if (timerAssentat.current) clearTimeout(timerAssentat.current);
    timerAssentat.current = setTimeout(() => {
      contenidor.current?.removeAttribute("data-movent");
      opts.current.onAssentat?.(t.current, mida.current.w, mida.current.h);
    }, 140);
  }, [contenidor, grup]);

  const aplica = useCallback(
    (n: Transformacio, moviment = true) => {
      t.current = limita(n);
      if (moviment) contenidor.current?.setAttribute("data-movent", "1");
      if (raf.current === null) raf.current = requestAnimationFrame(pinta);
    },
    [limita, pinta, contenidor]
  );

  const aturaAnim = () => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  };

  const vista = useCallback(
    (bb: Bbox, maxRel?: number, marge?: number, padBaix = 0): Transformacio => {
      const { w, h } = mida.current;
      // L'àrea visible és h - padBaix: el bbox queda centrat a sobre del full inferior
      return ajustaBbox(bb, w, Math.max(1, h - Math.max(0, padBaix)), marge ?? opts.current.marge ?? 16, maxRel ? { max: kInicial.current * maxRel } : {});
    },
    []
  );

  const animaCap = useCallback(
    (desti: Transformacio) => {
      aturaAnim();
      if (reduirMoviment()) return aplica(desti);
      const ori = { ...t.current };
      const t0 = performance.now();
      const dur = 380;
      // Interpolació en espai logarítmic del zoom (sensació de "vol")
      const pas = (ara: number) => {
        const p = Math.min(1, (ara - t0) / dur);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const k = Math.exp(Math.log(ori.k) + (Math.log(desti.k) - Math.log(ori.k)) * e);
        // Manté el centre interpolat linealment en coordenades del mapa
        const { w, h } = mida.current;
        const c0 = [(w / 2 - ori.x) / ori.k, (h / 2 - ori.y) / ori.k];
        const c1 = [(w / 2 - desti.x) / desti.k, (h / 2 - desti.y) / desti.k];
        const cx = c0[0] + (c1[0] - c0[0]) * e;
        const cy = c0[1] + (c1[1] - c0[1]) * e;
        aplica({ k, x: w / 2 - cx * k, y: h / 2 - cy * k });
        anim.current = p < 1 ? requestAnimationFrame(pas) : null;
      };
      anim.current = requestAnimationFrame(pas);
    },
    [aplica]
  );

  const zoom = useCallback(
    (factor: number, px?: number, py?: number) => {
      const { w, h } = mida.current;
      const desti = limita(zoomAlPunt(t.current, factor, px ?? w / 2, py ?? h / 2, 0.0001, 1e6));
      animaCap(desti);
    },
    [animaCap, limita]
  );

  const desplaca = useCallback(
    (dx: number, dy: number) => {
      aturaAnim();
      aplica({ ...t.current, x: t.current.x + dx, y: t.current.y + dy });
    },
    [aplica]
  );

  const animaA = useCallback((bb: Bbox, op: { maxRel?: number; marge?: number; padBaix?: number } = {}) => animaCap(limita(vista(bb, op.maxRel ?? 40, op.marge ?? 48, op.padBaix))), [animaCap, limita, vista]);

  const centraA = useCallback(
    (mx: number, my: number) => {
      const { w, h } = mida.current;
      const k = t.current.k;
      animaCap(limita({ k, x: w / 2 - mx * k, y: h / 2 - my * k }));
    },
    [animaCap, limita]
  );

  const reinicia = useCallback(() => animaCap(vista(opts.current.contingut)), [animaCap, vista]);

  // Mida del contenidor i vista inicial
  useEffect(() => {
    const el = contenidor.current;
    if (!el) return;
    const mesura = () => {
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      const abans = mida.current;
      mida.current = { w: r.width, h: r.height };
      const general = ajustaBbox(opts.current.contingut, r.width, r.height, opts.current.marge ?? 16);
      const kRelAbans = t.current.k / kInicial.current;
      kInicial.current = general.k;
      if (!tocat.current || abans.w === 0) {
        aplica(general, false);
      } else {
        // Conserva el centre i el zoom relatiu
        const cx = (abans.w / 2 - t.current.x) / t.current.k;
        const cy = (abans.h / 2 - t.current.y) / t.current.k;
        const k = general.k * kRelAbans;
        aplica({ k, x: r.width / 2 - cx * k, y: r.height / 2 - cy * k }, false);
      }
    };
    mesura();
    const ro = new ResizeObserver(mesura);
    ro.observe(el);
    return () => ro.disconnect();
  }, [contenidor, aplica]);

  // Punters: arrossegar, pinça, clic i doble toc
  useEffect(() => {
    const el = contenidor.current;
    if (!el) return;
    const punters = new Map<number, { x: number; y: number }>();
    let inici: { x: number; y: number; t: number; target: Element | null; moure: boolean } | null = null;
    let pinca: { d: number; mx: number; my: number } | null = null;
    let darrerToc: { x: number; y: number; t: number } | null = null;

    const local = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      // Els controls superposats (botons, llegenda…) no inicien cap arrossegament
      if ((e.target as Element).closest?.("[data-mapa-control]")) return;
      aturaAnim();
      tocat.current = true;
      const p = local(e);
      punters.set(e.pointerId, p);
      if (punters.size === 1) inici = { x: p.x, y: p.y, t: performance.now(), target: e.target as Element, moure: false };
      if (punters.size === 2) {
        const [a, b] = Array.from(punters.values());
        pinca = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        if (inici) inici.moure = true;
      }
    };

    const move = (e: PointerEvent) => {
      if (!punters.has(e.pointerId)) return;
      const p = local(e);
      const ant = punters.get(e.pointerId)!;
      punters.set(e.pointerId, p);
      if (punters.size >= 2 && pinca) {
        const [a, b] = Array.from(punters.values());
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const z = zoomAlPunt(t.current, d / Math.max(1, pinca.d), mx, my, 0.0001, 1e6);
        aplica({ k: z.k, x: z.x + (mx - pinca.mx), y: z.y + (my - pinca.my) });
        pinca = { d, mx, my };
        return;
      }
      if (!inici) return;
      if (!inici.moure && Math.hypot(p.x - inici.x, p.y - inici.y) > 5) {
        inici.moure = true;
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* el punter ja no existeix */
        }
      }
      if (inici.moure) aplica({ ...t.current, x: t.current.x + (p.x - ant.x), y: t.current.y + (p.y - ant.y) });
    };

    const up = (e: PointerEvent) => {
      if (!punters.has(e.pointerId)) return;
      const p = local(e);
      punters.delete(e.pointerId);
      if (punters.size < 2) pinca = null;
      if (punters.size === 0 && inici) {
        const era = inici;
        inici = null;
        if (!era.moure && performance.now() - era.t < 600) {
          const ara = performance.now();
          if (darrerToc && ara - darrerToc.t < 320 && Math.hypot(p.x - darrerToc.x, p.y - darrerToc.y) < 24) {
            darrerToc = null;
            zoom(2, p.x, p.y);
            return;
          }
          darrerToc = { x: p.x, y: p.y, t: ara };
          opts.current.onClic?.(era.target, p.x, p.y, e);
        }
      }
    };

    const cancel = (e: PointerEvent) => {
      punters.delete(e.pointerId);
      if (punters.size < 2) pinca = null;
      if (punters.size === 0) inici = null;
    };

    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest?.("[data-mapa-control]")) return;
      e.preventDefault();
      aturaAnim();
      tocat.current = true;
      const p = local(e);
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const factor = Math.exp(-Math.max(-300, Math.min(300, dy)) * (e.ctrlKey ? 0.01 : 0.0022));
      aplica(zoomAlPunt(t.current, factor, p.x, p.y, 0.0001, 1e6));
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("wheel", wheel);
    };
  }, [contenidor, aplica, zoom]);

  useEffect(
    () => () => {
      // (Strict Mode munta, desmunta i torna a muntar: cal deixar les refs netes)
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
      aturaAnim();
      if (timerAssentat.current) clearTimeout(timerAssentat.current);
      timerAssentat.current = null;
    },
    []
  );

  return { t, kInicial, mida, zoom, desplaca, animaA, centraA, reinicia };
}
