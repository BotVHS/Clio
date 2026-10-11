"use client";

/**
 * Línia de temps multipista (docs/altaveu/v2-pla.md §11.1, revisio-ui.md §3.1):
 *   - barra d'eines d'icones (selecció, talla, roll, slip · ripple, imantació ·
 *     divideix, elimina, marcador · zoom);
 *   - capçaleres de pista de 120 px (ull, cadenat, mut/solo, gravar, ducking);
 *   - regle mono amb marcadors, capçal d'1 px i línia d'imantació d'accent;
 *   - pistes: V1 principal magnètica, superposicions, gràfics, subtítols i àudio;
 *   - arrossegar clips (també entre pistes), retallar vores, roll, slip, tallar;
 *   - carrils de fotogrames clau (Alt+clic), corbes de volum i de ducking;
 *   - deixar-hi mitjans, gràfics, efectes i transicions des dels panells.
 *
 * Rendiment (docs/altaveu/rendiment.md): virtualització horitzontal (només es
 * renderitzen els blocs, subtítols, transicions i marcadors d'una finestra de
 * 3 amplades de vista al voltant del scroll), blocs memoritzats (`BlocClip`,
 * amb manegadors estables), regle en un llenç, miniatures i ona en llenços que
 * només cobreixen el tros visible, gestos d'arrossegar agrupats a un canvi per
 * fotograma (rAF) i capçal mogut directament al DOM.
 */

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Bookmark,
  Eye,
  EyeOff,
  Headphones,
  Lock,
  Magnet,
  Maximize2,
  Mic,
  SquareSplitHorizontal,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  Diamond,
  ChevronDown,
} from "lucide-react";
import {
  imanta,
  imantaBloc,
  mouClip,
  mouKeyframe,
  posaKeyframe,
  puntsImantacio,
  retallaClip,
  rollEdicio,
  slipClip,
  treuKeyframe,
  actualitzaPista,
  actualitzaEdicio,
  esCompatible,
} from "@/lib/altaveu/accions-edicio";
import { soloExclusiu } from "@/lib/altaveu/accions/muntatge";
import { pistaPrincipal, trobaClip, type Clip, type Edicio, type Pista } from "@/lib/altaveu/edicio";
import { corbaDucking, duradaClip, fiClip, liniesALaLiniaDeTemps, type PuntCorba } from "@/lib/altaveu/temps";
import type { RecursDetall } from "@/lib/altaveu/api";
import type { DragRecurs } from "../../mitjans/tipus";
import { llegeixDragRecurs, resolDragRecurs } from "../../mitjans/api";
import { useEditor } from "../EditorContext";
import { EINES_TIMELINE, FILES_TIMELINE, MENU_CLIP, eina as einaReg, type FilaTimeline } from "../registre";
import { alFotograma, formatTC } from "../format";
import { MIME_EFECTE, MIME_GRAFIC, MIME_RECURS, MIME_TRANSICIO, useOperacions, type DragGrafic } from "../operacions";
import { BotoIcona, FOCUS, ItemMenu, Lliscador, Menu, SeparadorMenu } from "../ui";
import { CorbaDucking, CorbaVolum, LlencPista, fonsBloc, pintatAlLlenc } from "./Blocs";
import { ALT_REGLE, AMPLE_CAPCALERA, alcadaPista, etiquetesPistes, nomClip, nomPropietat, pasRegle } from "./util";

type Fila =
  | { tipus: "pista"; pista: Pista; h: number; top: number }
  | { tipus: "carril"; pista: Pista; clip: Clip; prop: string; h: number; top: number }
  | { tipus: "subtitols"; h: number; top: number }
  | { tipus: "especial"; fila: FilaTimeline; h: number; top: number }
  | { tipus: "nova"; h: number; top: number };

const ALT_CARRIL = 18;
const ALT_SUBTITOLS = 20;
const ALT_NOVA = 28;
const PPS_MIN = 4;
const PPS_MAX = 600;

// v3: eines, files especials i accions del menú de clip del registre (components/altaveu/editor/registre)

export function Timeline({ alcada }: { alcada?: number }) {
  const c = useEditor();
  const { e, ed, rep, seleccio, selecciona, eina, setEina, imantacio, setImantacio, ripple, setRipple, recursos, limits, editable, carrils, alternaCarrils, avisa } = c;
  const ops = useOperacions();
  const scroll = useRef<HTMLDivElement>(null);
  const contingut = useRef<HTMLDivElement>(null);
  const capcal = useRef<HTMLDivElement>(null);
  const [pps, setPps] = useState(40);
  const [ample, setAmple] = useState(800);
  // Línia d'imantació: directament al DOM (abans, un re-render de tota la línia de temps per moviment)
  const imantRef = useRef<HTMLDivElement>(null);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const setImantat = useCallback((punt: number | null) => {
    const el = imantRef.current;
    if (!el) return;
    if (punt == null) el.style.display = "none";
    else {
      el.style.display = "block";
      el.style.left = `${AMPLE_CAPCALERA + punt * ppsRef.current}px`;
    }
  }, []);
  const [menu, setMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);
  const [desti, setDesti] = useState<{ y: number; h: number; t: number; tipus: "pista" | "tall" } | null>(null);
  const [menuDucking, setMenuDucking] = useState<string | null>(null);
  // Virtualització: finestra renderitzada (px de la zona de pistes), quantitzada a mitja amplada de vista
  const [finestra, setFinestra] = useState({ x0: 0, x1: 4000 });
  const ajustat = useRef(false);
  const durada = rep.durada;
  const etiquetes = useMemo(() => etiquetesPistes(e), [e]);
  const principal = pistaPrincipal(e);
  const linies = useMemo(() => (e.subtitols.activat ? liniesALaLiniaDeTemps(e) : []), [e]);
  const corba = useMemo(() => corbaDucking(e, c.metes), [e, c.metes]);

  // Files (de dalt a baix): gràfics i superposicions, V1, subtítols, àudio, zona de pista nova
  const files = useMemo(() => {
    const out: Fila[] = [];
    let top = ALT_REGLE;
    // v3: files especials del registre
    const especials = (posicio: FilaTimeline["posicio"]) => {
      for (const fila of FILES_TIMELINE) {
        if (fila.posicio !== posicio || !fila.visible(c)) continue;
        out.push({ tipus: "especial", fila, h: fila.alcada, top });
        top += fila.alcada;
      }
    };
    especials("dalt");
    const afegeixPista = (p: Pista) => {
      const h = alcadaPista(p);
      out.push({ tipus: "pista", pista: p, h, top });
      top += h;
      for (const cl of p.clips as Clip[]) {
        if (!carrils.has(cl.id)) continue;
        for (const prop of Object.keys(cl.keyframes ?? {})) {
          out.push({ tipus: "carril", pista: p, clip: cl, prop, h: ALT_CARRIL, top });
          top += ALT_CARRIL;
        }
      }
    };
    const visuals = e.pistes.filter((p) => p.tipus !== "audio").reverse();
    for (const p of visuals) {
      afegeixPista(p);
      if (p.tipus === "video" && p.principal && (e.subtitols.linies.length || e.subtitols.activat)) {
        out.push({ tipus: "subtitols", h: ALT_SUBTITOLS, top });
        top += ALT_SUBTITOLS;
      }
      if (p.tipus === "video" && p.principal) especials("sota-principal");
    }
    for (const p of e.pistes) if (p.tipus === "audio") afegeixPista(p);
    especials("baix");
    out.push({ tipus: "nova", h: ALT_NOVA, top });
    top += ALT_NOVA;
    return { files: out, alt: top };
  }, [e, carrils, c]);

  // Ample visible i ajust inicial del zoom
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const calc = () => setAmple(el.clientWidth - AMPLE_CAPCALERA);
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ajusta = useCallback(() => {
    const d = Math.max(1, rep.durada);
    setPps(Math.min(PPS_MAX, Math.max(PPS_MIN, (ample - 40) / d)));
    if (scroll.current) scroll.current.scrollLeft = 0;
  }, [ample, rep]);
  useEffect(() => {
    if (!ajustat.current && ample > 100 && durada > 0) {
      ajustat.current = true;
      ajusta();
    }
  }, [ample, durada, ajusta]);

  const xDe = useCallback((t: number) => t * pps, [pps]);
  const amplaContingut = Math.max(ample, (durada + 10) * pps);

  // Finestra visible (es recalcula en fer scroll; només canvia en creuar un quantum)
  const recalculaFinestra = useCallback(() => {
    const el = scroll.current;
    if (!el) return;
    const W = Math.max(200, el.clientWidth - AMPLE_CAPCALERA);
    const Q = Math.max(100, Math.round(W / 2));
    const sl = el.scrollLeft;
    const x0 = Math.max(0, Math.floor((sl - W) / Q) * Q);
    const x1 = Math.ceil((sl + 2 * W) / Q) * Q;
    setFinestra((f) => (f.x0 === x0 && f.x1 === x1 ? f : { x0, x1 }));
  }, []);
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    el.addEventListener("scroll", recalculaFinestra, { passive: true });
    return () => el.removeEventListener("scroll", recalculaFinestra);
  }, [recalculaFinestra]);
  useEffect(() => recalculaFinestra(), [ample, pps, recalculaFinestra]);

  // Capçal: actualització directa del DOM (sense re-render per fotograma)
  useEffect(() => {
    return rep.subscriu((t) => {
      const x = t * pps;
      if (capcal.current) capcal.current.style.transform = `translateX(${x}px)`;
      const sc = scroll.current;
      if (sc && rep.estatActual.reproduint) {
        const vis0 = sc.scrollLeft;
        const vis1 = vis0 + sc.clientWidth - AMPLE_CAPCALERA;
        if (x < vis0 || x > vis1 - 24) sc.scrollLeft = Math.max(0, x - 40);
      }
    });
  }, [rep, pps]);

  // Zoom amb Ctrl/⌘ + roda al voltant del punter
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    // Els esdeveniments de la roda s'acumulen i s'apliquen un cop per fotograma (un sol re-render)
    let delta = 0;
    let xv = 0;
    let raf = 0;
    const onWheel = (ev: WheelEvent) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      ev.preventDefault();
      const r = el.getBoundingClientRect();
      xv = ev.clientX - r.left - AMPLE_CAPCALERA;
      delta += ev.deltaY;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const t = (el.scrollLeft + xv) / pps;
        const nou = Math.min(PPS_MAX, Math.max(PPS_MIN, pps * Math.exp(-delta * 0.002)));
        delta = 0;
        setPps(nou);
        requestAnimationFrame(() => {
          el.scrollLeft = Math.max(0, t * nou - xv);
        });
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [pps]);

  // ─── Coordenades del punter ───────────────────────────────────────────────

  const tDelPunter = useCallback(
    (clientX: number) => {
      const r = contingut.current?.getBoundingClientRect();
      if (!r) return 0;
      return Math.max(0, (clientX - r.left - AMPLE_CAPCALERA) / pps);
    },
    [pps],
  );
  const filaDelPunter = useCallback(
    (clientY: number): Fila | null => {
      const r = contingut.current?.getBoundingClientRect();
      if (!r) return null;
      const y = clientY - r.top;
      return files.files.find((f) => y >= f.top && y < f.top + f.h) ?? (y >= files.alt - ALT_NOVA ? files.files[files.files.length - 1] : null);
    },
    [files],
  );
  const fps = e.fps || 30;
  const tol = 8 / pps;

  // ─── Arrossegar clips ─────────────────────────────────────────────────────

  const gest = useRef<null | {
    mode: "mou" | "vora" | "roll" | "slip" | "kf";
    id: string;
    costat?: "inici" | "fi";
    x0: number;
    y0: number;
    snapshot: Edicio;
    t0: number;
    dur: number;
    actiu: boolean;
    punts: number[];
    prop?: string;
    kfT?: number;
  }>(null);

  // Els canvis d'un gest s'apliquen com a molt un cop per fotograma (l'últim guanya)
  const edRef = useRef(ed);
  edRef.current = ed;
  const pendentGest = useRef<{ etiqueta: string; fn: (x: Edicio) => Edicio; clau: string } | null>(null);
  const rafGest = useRef(0);
  const aplicaGest = useCallback(() => {
    if (rafGest.current) cancelAnimationFrame(rafGest.current);
    rafGest.current = 0;
    const p = pendentGest.current;
    pendentGest.current = null;
    if (p) edRef.current.canvia(p.etiqueta, p.fn, p.clau);
  }, []);
  const canviaGest = (etiqueta: string, fn: (x: Edicio) => Edicio, clau: string) => {
    pendentGest.current = { etiqueta, fn, clau };
    if (!rafGest.current) rafGest.current = requestAnimationFrame(aplicaGest);
  };
  useEffect(() => () => cancelAnimationFrame(rafGest.current), []);

  const iniciaGest = (ev: React.PointerEvent, g: NonNullable<typeof gest.current>) => {
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    gest.current = g;
  };

  const onBlocDown = (ev: React.PointerEvent, cl: Clip, p: Pista) => {
    if (ev.button !== 0) return;
    if (ev.altKey) {
      ev.stopPropagation();
      if (Object.keys(cl.keyframes ?? {}).length) alternaCarrils(cl.id);
      else if (cl.tipus === "audio" || cl.tipus === "video") {
        // Alt+clic a un clip amb àudio: afegeix un punt de volum
        const t = tDelPunter(ev.clientX) - cl.inici;
        ed.canvia("Punt de volum", (x) => posaKeyframe(x, cl.id, "volum", t));
      }
      return;
    }
    if (ev.shiftKey || ev.metaKey || ev.ctrlKey) selecciona([cl.id], "alterna");
    else if (!seleccio.includes(cl.id)) selecciona([cl.id]);
    if (!editable || p.bloquejada) return;
    // v3: eines del registre amb gest propi («tall» és l'exemple base)
    const er = einaReg(eina);
    if (er?.clipPointerDown) {
      let t = alFotograma(tDelPunter(ev.clientX), fps);
      if (imantacio) t = imanta(t, [rep.t], tol).t;
      if (er.clipPointerDown({ c, ev, clip: cl, pista: p, t })) return;
    }
    const punts = imantacio ? puntsImantacio(e, { excloure: new Set([cl.id]), capcal: rep.t }) : [];
    iniciaGest(ev, { mode: eina === "slip" ? "slip" : "mou", id: cl.id, x0: ev.clientX, y0: ev.clientY, snapshot: e, t0: cl.inici, dur: duradaClip(cl), actiu: false, punts });
  };

  const onVoraDown = (ev: React.PointerEvent, cl: Clip, p: Pista, costat: "inici" | "fi") => {
    if (ev.button !== 0 || !editable || p.bloquejada) return;
    if (!seleccio.includes(cl.id)) selecciona([cl.id]);
    const punts = imantacio ? puntsImantacio(e, { excloure: new Set([cl.id]), capcal: rep.t }) : [];
    if (eina === "roll" || ev.altKey) {
      // Roll al tall: el clip A és el de l'esquerra
      const clips = p.clips as Clip[];
      const i = clips.indexOf(cl);
      const a = costat === "fi" ? cl : clips[i - 1];
      if (a) {
        iniciaGest(ev, { mode: "roll", id: a.id, x0: ev.clientX, y0: ev.clientY, snapshot: e, t0: fiClip(a), dur: 0, actiu: false, punts });
        return;
      }
    }
    iniciaGest(ev, { mode: "vora", id: cl.id, costat, x0: ev.clientX, y0: ev.clientY, snapshot: e, t0: costat === "inici" ? cl.inici : fiClip(cl), dur: duradaClip(cl), actiu: false, punts });
  };

  const onMove = (ev: React.PointerEvent) => {
    const g = gest.current;
    if (!g) return;
    const dx = ev.clientX - g.x0;
    if (!g.actiu && Math.abs(dx) < 3 && Math.abs(ev.clientY - g.y0) < 3) return;
    g.actiu = true;
    const dt = dx / pps;
    if (g.mode === "mou") {
      let t = Math.max(0, g.t0 + dt);
      let punt: number | null = null;
      if (imantacio) {
        const r = imantaBloc(t, t + g.dur, g.punts, tol);
        t += r.delta;
        punt = r.punt;
      }
      t = alFotograma(t, fps);
      setImantat(punt);
      const fila = filaDelPunter(ev.clientY);
      const cl = trobaClip(g.snapshot, g.id)?.clip;
      let pistaId: string | null = trobaClip(g.snapshot, g.id)?.pista.id ?? null;
      if (fila?.tipus === "pista" && cl && esCompatible(fila.pista, cl) && !fila.pista.bloquejada) pistaId = fila.pista.id;
      else if (fila?.tipus === "nova") pistaId = null;
      canviaGest("Mou el clip", () => mouClip(g.snapshot, g.id, { pistaId, t }), `mou:${g.id}`);
    } else if (g.mode === "vora") {
      let t = g.t0 + dt;
      let punt: number | null = null;
      if (imantacio) {
        const r = imanta(t, g.punts, tol);
        t = r.t;
        punt = r.punt;
      }
      t = alFotograma(t, fps);
      setImantat(punt);
      canviaGest("Retalla", () => retallaClip(g.snapshot, g.id, g.costat!, t, { ripple, limits }), `vora:${g.id}:${g.costat}`);
    } else if (g.mode === "roll") {
      let t = g.t0 + dt;
      let punt: number | null = null;
      if (imantacio) {
        const r = imanta(t, g.punts, tol);
        t = r.t;
        punt = r.punt;
      }
      setImantat(punt);
      canviaGest("Roll", () => rollEdicio(g.snapshot, g.id, alFotograma(t, fps) - g.t0, { limits }), `roll:${g.id}`);
    } else if (g.mode === "slip") {
      const cl = trobaClip(g.snapshot, g.id)?.clip;
      const vel = cl && "velocitat" in cl ? cl.velocitat || 1 : 1;
      canviaGest("Slip", () => slipClip(g.snapshot, g.id, -dt * vel, { limits }), `slip:${g.id}`);
    } else if (g.mode === "kf" && g.prop != null && g.kfT != null) {
      const cl = trobaClip(g.snapshot, g.id)?.clip;
      if (!cl) return;
      const tA = alFotograma(Math.min(duradaClip(cl), Math.max(0, g.kfT + dt)), fps);
      canviaGest("Mou el fotograma clau", () => mouKeyframe(g.snapshot, g.id, g.prop!, g.kfT!, tA), `kf:${g.id}:${g.prop}`);
    }
  };

  const onUp = () => {
    const g = gest.current;
    gest.current = null;
    setImantat(null);
    if (!g) return;
    aplicaGest();
    ed.tancaGrup();
    if (!g.actiu && g.mode === "kf" && g.kfT != null) {
      const cl = trobaClip(e, g.id)?.clip;
      if (cl) rep.seek(cl.inici + g.kfT);
    }
  };

  // ─── Regle: scrub ─────────────────────────────────────────────────────────

  const regleArr = useRef(false);
  const onRegleDown = (ev: React.PointerEvent) => {
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    regleArr.current = true;
    if (rep.estatActual.reproduint) rep.pausa();
    rep.seek(alFotograma(tDelPunter(ev.clientX), fps));
  };
  const puntsScrub = useRef<number[] | null>(null);
  const onRegleMove = (ev: React.PointerEvent) => {
    if (!regleArr.current) return;
    let t = tDelPunter(ev.clientX);
    if (imantacio) {
      // Els punts d'imantació es calculen un cop per gest (no a cada moviment)
      const punts = (puntsScrub.current ??= puntsImantacio(e));
      const r = imanta(t, punts, tol);
      t = r.t;
      setImantat(r.punt);
    }
    // El Reproductor ja agrupa els seeks d'un mateix fotograma (un sol pintat per rAF)
    rep.seek(alFotograma(t, fps));
  };
  const onRegleUp = () => {
    regleArr.current = false;
    puntsScrub.current = null;
    setImantat(null);
  };

  // ─── Deixar-hi coses (Mitjans, galeries) ──────────────────────────────────

  const tipusDrag = (dt: DataTransfer) => Array.from(dt.types);
  const onDragOver = (ev: React.DragEvent) => {
    const tipus = tipusDrag(ev.dataTransfer);
    if (![MIME_RECURS, MIME_GRAFIC, MIME_EFECTE, MIME_TRANSICIO].some((m) => tipus.includes(m)) || !editable) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "copy";
    const t = tDelPunter(ev.clientX);
    if (tipus.includes(MIME_TRANSICIO) && principal) {
      const fila = files.files.find((f) => f.tipus === "pista" && f.pista === principal)!;
      let millor = 0;
      let d = Infinity;
      for (let i = 0; i < principal.clips.length - 1; i++) {
        const tt = fiClip(principal.clips[i]);
        if (Math.abs(tt - t) < d) {
          d = Math.abs(tt - t);
          millor = tt;
        }
      }
      setDesti({ y: fila.top, h: fila.h, t: millor, tipus: "tall" });
      return;
    }
    const fila = filaDelPunter(ev.clientY);
    if (fila) setDesti({ y: fila.top, h: fila.h, t: imantacio ? imanta(t, puntsImantacio(e, { capcal: rep.t }), tol).t : t, tipus: "pista" });
  };
  const onDrop = async (ev: React.DragEvent) => {
    const d = desti;
    setDesti(null);
    if (!editable) return;
    ev.preventDefault();
    const t = d?.t ?? tDelPunter(ev.clientX);
    const fila = filaDelPunter(ev.clientY);
    const dt = ev.dataTransfer;
    try {
      if (dt.types.includes(MIME_TRANSICIO)) {
        const { tipus } = JSON.parse(dt.getData(MIME_TRANSICIO));
        const a = principal?.clips.find((x) => Math.abs(fiClip(x) - t) < 0.01);
        ops.aplicaTransicio(tipus, a?.id);
        return;
      }
      if (dt.types.includes(MIME_EFECTE)) {
        const { efecte } = JSON.parse(dt.getData(MIME_EFECTE));
        const cl = fila?.tipus === "pista" ? (fila.pista.clips as Clip[]).find((x) => t >= x.inici && t < fiClip(x)) : null;
        if (cl) ops.aplicaEfecte(efecte, cl.id);
        else avisa("Deixa l'efecte sobre un clip");
        return;
      }
      if (dt.types.includes(MIME_GRAFIC)) {
        const g = JSON.parse(dt.getData(MIME_GRAFIC)) as DragGrafic;
        const pistaId = fila?.tipus === "pista" && fila.pista.tipus === "grafics" ? fila.pista.id : null;
        const dd = { pistaId: pistaId ?? e.pistes.filter((p) => p.tipus === "grafics").at(-1)?.id ?? null, t };
        if (g.tipus === "text") ops.afegeixText(g.preset, dd);
        else if (g.tipus === "adhesiu") ops.afegeixAdhesiu(g.emoji, dd);
        else ops.afegeixRetol(g, dd);
        return;
      }
      if (dt.types.includes(MIME_RECURS)) {
        let drag = llegeixDragRecurs(dt) as DragRecurs | null;
        if (!drag) return;
        if (c.dades.mode === "api" && (!drag.recursId || !recursos.has(drag.recursId))) {
          if (!drag.recursId) avisa("Preparant el mitjà…");
          const r = await resolDragRecurs(drag, { id: c.projecte.id, espaiSlug: c.projecte.ambit?.slug ?? null });
          c.afegeixRecurs(r.recurs);
          drag = { ...drag, recursId: r.recurs.id, tipus: r.recurs.tipus, entrada: r.entrada ?? drag.entrada, sortida: r.sortida ?? drag.sortida, durada: r.recurs.durada, nom: drag.nom ?? r.recurs.nom };
        }
        const tipusPista = drag.tipus === "AUDIO" ? "audio" : "video";
        let pistaId: string | null = null;
        if (fila?.tipus === "pista" && fila.pista.tipus === tipusPista && !fila.pista.bloquejada) pistaId = fila.pista.id;
        else if (fila?.tipus !== "nova" && tipusPista === "video" && fila?.tipus === "pista" && fila.pista.tipus !== "video") pistaId = null;
        else if (fila?.tipus !== "nova" && !pistaId) pistaId = tipusPista === "video" ? (principal?.id ?? null) : null;
        ops.insereixRecurs(drag, { pistaId, t });
      }
    } catch (err) {
      avisa(err instanceof Error ? err.message : "No s'ha pogut afegir", "error");
    }
  };

  // ─── Manegadors estables dels blocs ───────────────────────────────────────

  const darrers = useRef<ManegadorsBloc>(null as unknown as ManegadorsBloc);
  darrers.current = {
    blocDown: (ev, clipId) => {
      const f = trobaClip(e, clipId);
      if (f) onBlocDown(ev, f.clip, f.pista);
    },
    voraDown: (ev, clipId, _pistaId, costat) => {
      const f = trobaClip(e, clipId);
      if (f) onVoraDown(ev, f.clip, f.pista, costat);
    },
    move: onMove,
    up: onUp,
    menu: (ev, clipId) => {
      ev.preventDefault();
      if (!seleccio.includes(clipId)) selecciona([clipId]);
      const r = contingut.current!.getBoundingClientRect();
      setMenu({ x: ev.clientX - r.left, y: ev.clientY - r.top, clipId });
    },
    tecla: (ev, clipId) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        selecciona([clipId], ev.shiftKey ? "alterna" : "substitueix");
      }
    },
    volum: (clipId, de, a) =>
      ed.canvia(
        "Volum",
        (x) => {
          let y = x;
          if (Math.abs(de.t - a.t) > 1e-3) y = mouKeyframe(y, clipId, "volum", de.t, a.t);
          return posaKeyframe(y, clipId, "volum", a.t, a.v);
        },
        `vol:${clipId}`,
      ),
    volumFinal: () => ed.tancaGrup(),
  };
  const manegadors = useMemo<ManegadorsBloc>(
    () => ({
      blocDown: (...a) => darrers.current.blocDown(...a),
      voraDown: (...a) => darrers.current.voraDown(...a),
      move: (ev) => darrers.current.move(ev),
      up: () => darrers.current.up(),
      menu: (...a) => darrers.current.menu(...a),
      tecla: (...a) => darrers.current.tecla(...a),
      volum: (...a) => darrers.current.volum(...a),
      volumFinal: () => darrers.current.volumFinal(),
    }),
    [],
  );
  const selSet = useMemo(() => new Set(seleccio), [seleccio]);
  const alternaMenuDucking = useCallback((id: string | null) => setMenuDucking(id), []);
  const cursorBloc = einaReg(eina)?.cursor ?? "";
  const dinsFinestra = (t0: number, t1: number) => t1 * pps >= finestra.x0 && t0 * pps <= finestra.x1;

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <section aria-label="Línia de temps" className="flex flex-col min-h-0 bg-studio-1" style={alcada ? { height: alcada } : undefined}>
      {/* Barra d'eines */}
      <div className="h-28 px-8 flex items-center gap-2 border-b border-studio-line shrink-0" role="toolbar" aria-label="Eines de la línia de temps">
        {EINES_TIMELINE.map((x) => (
          <BotoIcona key={x.id} icona={x.icona} label={x.nom} drecera={x.tecla} commuta actiu={eina === x.id} onClick={() => setEina(x.id)} />
        ))}
        <span className="w-1 h-16 bg-studio-line mx-6" aria-hidden />
        <BotoIcona icona={ArrowLeftRight} label="Ripple a les pistes lliures" commuta actiu={ripple} onClick={() => setRipple(!ripple)} />
        <BotoIcona icona={Magnet} label="Imantació" drecera="S" commuta actiu={imantacio} onClick={() => setImantacio(!imantacio)} />
        <span className="w-1 h-16 bg-studio-line mx-6" aria-hidden />
        <BotoIcona icona={SquareSplitHorizontal} label="Divideix al capçal" drecera="Ctrl+K" disabled={!editable} onClick={() => ops.divideix()} />
        <BotoIcona icona={Trash2} label="Elimina" drecera="Supr" disabled={!editable || !seleccio.length} onClick={() => ops.elimina()} />
        <BotoIcona icona={Bookmark} label="Afegeix un marcador" drecera="M" disabled={!editable} onClick={() => ops.marcador()} />
        <div className="flex-1" />
        <BotoIcona icona={ZoomOut} label="Allunya" drecera="−" onClick={() => setPps((p) => Math.max(PPS_MIN, p / 1.4))} />
        <input
          type="range"
          aria-label="Zoom de la línia de temps"
          min={Math.log(PPS_MIN)}
          max={Math.log(PPS_MAX)}
          step={0.01}
          value={Math.log(pps)}
          onChange={(ev) => setPps(Math.exp(Number(ev.target.value)))}
          className="w-[80px] h-16 accent-accent cursor-pointer"
        />
        <BotoIcona icona={ZoomIn} label="Apropa" drecera="+" onClick={() => setPps((p) => Math.min(PPS_MAX, p * 1.4))} />
        <BotoIcona icona={Maximize2} label="Ajusta a la finestra" drecera="Maj+Z" onClick={ajusta} />
      </div>

      <div ref={scroll} className="relative flex-1 min-h-0 overflow-auto" onDragLeave={() => setDesti(null)}>
        <div
          ref={contingut}
          className="relative"
          style={{ width: AMPLE_CAPCALERA + amplaContingut, height: files.alt }}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onPointerDown={(ev) => {
            if (ev.target === ev.currentTarget) selecciona([]);
          }}
        >
          {/* Regle */}
          <div className="sticky top-0 z-30 flex" style={{ height: ALT_REGLE }}>
            <div className="sticky left-0 z-10 shrink-0 bg-studio-2 border-b border-r border-studio-line" style={{ width: AMPLE_CAPCALERA }}>
              <span className="block px-8 pt-3 font-mono text-[10px] text-studio-text-3" aria-hidden>
                {e.fps} fps
              </span>
            </div>
            <div
              className="relative flex-1 bg-studio-1 border-b border-studio-line cursor-text touch-none"
              onPointerDown={onRegleDown}
              onPointerMove={onRegleMove}
              onPointerUp={onRegleUp}
              aria-label="Regle: arrossega per moure el capçal"
            >
              <RegleLlenc scroll={scroll} pps={pps} durada={durada} />
              {e.marcadors.filter((m) => dinsFinestra(m.t, m.t)).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  title={`${m.nom}${m.tipus === "capitol" ? " · capítol" : ""}`}
                  aria-label={`Marcador ${m.nom}`}
                  onPointerDown={(ev) => ev.stopPropagation()}
                  onClick={() => rep.seek(m.t)}
                  className={`absolute top-0 -ml-4 w-8 h-8 ${FOCUS}`}
                  style={{ left: xDe(m.t) }}
                >
                  <span className="block w-6 h-6 mx-auto rotate-45" style={{ background: m.color }} />
                </button>
              ))}
            </div>
          </div>

          {/* Files */}
          {files.files.map((f) => {
            if (f.tipus === "nova")
              return (
                <div key="nova" className="absolute left-0 right-0 flex" style={{ top: f.top, height: f.h }}>
                  <div className="sticky left-0 z-10 shrink-0 bg-studio-2 border-r border-studio-line" style={{ width: AMPLE_CAPCALERA }} />
                  <div className="flex-1 flex items-center pl-8 text-[11px] text-studio-mute select-none">{desti && desti.y === f.top ? "Pista nova" : ""}</div>
                </div>
              );
            if (f.tipus === "especial") {
              const Fila = f.fila.Component;
              return (
                <div key={`esp:${f.fila.id}`} className="absolute left-0 right-0 flex border-b border-studio-line" style={{ top: f.top, height: f.h }}>
                  <div className="sticky left-0 z-10 shrink-0 bg-studio-2 border-r border-studio-line flex items-center px-8" style={{ width: AMPLE_CAPCALERA }}>
                    <span className="text-[11px] text-studio-text-2 truncate">{f.fila.nom}</span>
                  </div>
                  <div className="relative flex-1">
                    <Fila c={c} pps={pps} ample={ample} />
                  </div>
                </div>
              );
            }
            if (f.tipus === "subtitols")
              return (
                <div key="subs" className="absolute left-0 right-0 flex border-b border-studio-line" style={{ top: f.top, height: f.h }}>
                  <div className="sticky left-0 z-10 shrink-0 bg-studio-2 border-r border-studio-line flex items-center px-8" style={{ width: AMPLE_CAPCALERA }}>
                    <span className="text-[11px] text-studio-text-2 truncate">Subtítols</span>
                  </div>
                  <div className="relative flex-1">
                    {linies.map((l) => {
                      if (!dinsFinestra(l.inici, l.fi)) return null;
                      const w = (l.fi - l.inici) * pps;
                      return (
                        <button
                          key={l.id + l.inici}
                          type="button"
                          onClick={() => {
                            rep.seek(l.inici);
                            c.selecciona([]);
                            c.setPestanya("subtitols");
                          }}
                          title={l.text}
                          className={`absolute top-2 bottom-2 rounded-[2px] bg-[#2E2E2E] hover:bg-studio-4 overflow-hidden text-left px-3 ${FOCUS}`}
                          style={{ left: xDe(l.inici), width: Math.max(2, w - 1) }}
                        >
                          {w >= 48 && <span className="block text-[10px] leading-[14px] text-studio-text-2 truncate">{l.text.replace(/\n/g, " ")}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            if (f.tipus === "carril") {
              const kfs = f.clip.keyframes?.[f.prop] ?? [];
              return (
                <div key={`k:${f.clip.id}:${f.prop}`} className="absolute left-0 right-0 flex border-b border-studio-line/60" style={{ top: f.top, height: f.h }}>
                  <div className="sticky left-0 z-10 shrink-0 bg-studio-1 border-r border-studio-line flex items-center pl-16 pr-4" style={{ width: AMPLE_CAPCALERA }}>
                    <span className="text-[10px] text-studio-text-3 truncate" title={nomPropietat(f.prop, f.clip)}>
                      {nomPropietat(f.prop, f.clip)}
                    </span>
                  </div>
                  <div className="relative flex-1">
                    <div className="absolute top-1/2 h-1 bg-studio-line" style={{ left: xDe(f.clip.inici), width: duradaClip(f.clip) * pps }} aria-hidden />
                    {kfs.map((k) => (
                      <button
                        key={k.t}
                        type="button"
                        aria-label={`Fotograma clau a ${formatTC(f.clip.inici + k.t)}`}
                        title="Arrossega per moure · doble clic per treure"
                        className={`absolute top-1/2 -mt-5 -ml-5 w-10 h-10 flex items-center justify-center text-accent touch-none ${FOCUS}`}
                        style={{ left: xDe(f.clip.inici + k.t) }}
                        onPointerDown={(ev) => {
                          if (!editable) return;
                          iniciaGest(ev, { mode: "kf", id: f.clip.id, prop: f.prop, kfT: k.t, x0: ev.clientX, y0: ev.clientY, snapshot: e, t0: 0, dur: 0, actiu: false, punts: [] });
                        }}
                        onPointerMove={onMove}
                        onPointerUp={onUp}
                        onDoubleClick={() => ed.canvia("Treu el fotograma clau", (x) => treuKeyframe(x, f.clip.id, f.prop, k.t))}
                      >
                        <Diamond size={9} className="fill-current" aria-hidden />
                      </button>
                    ))}
                  </div>
                </div>
              );
            }
            const p = f.pista;
            const esPrincipal = p.tipus === "video" && p.principal;
            const clips = p.clips as Clip[];
            return (
              <div key={p.id} className={`absolute left-0 right-0 flex border-b border-studio-line ${p.oculta ? "opacity-50" : ""}`} style={{ top: f.top, height: f.h }}>
                <CapcaleraPista pista={p} etiqueta={etiquetes.get(p.id) ?? ""} menuDucking={menuDucking === p.id} setMenuDucking={alternaMenuDucking} />
                <div className={`relative flex-1 ${esPrincipal ? "bg-studio-0/40" : ""}`}>
                  {/* Miniatures i ones de tota la pista en un sol llenç de la mida de la vista */}
                  {(p.tipus === "video" || p.tipus === "audio") && <LlencPista clips={clips} pps={pps} h={f.h - 4} ample={ample} recursos={recursos} scroll={scroll} />}
                  {clips.map((cl) => {
                    const x = cl.inici * pps;
                    const w = Math.max(2, duradaClip(cl) * pps);
                    // Virtualització: només els blocs dins la finestra renderitzada
                    if (x > finestra.x1 || x + w < finestra.x0) return null;
                    return (
                      <BlocClip
                        key={cl.id}
                        cl={cl}
                        pistaId={p.id}
                        pistaTipus={p.tipus}
                        musica={p.tipus === "audio" && p.rol === "musica"}
                        bloquejada={!!p.bloquejada}
                        esPrincipal={esPrincipal}
                        h={f.h - 4}
                        pps={pps}
                        sel={selSet.has(cl.id)}
                        recursos={recursos}
                        editable={editable}
                        cursor={cursorBloc}
                        corba={e.ducking.activat && p.tipus === "audio" && p.rol === "musica" ? corba : null}
                        vis0={Math.max(0, finestra.x0 - x)}
                        m={manegadors}
                      />
                    );
                  })}
                  {esPrincipal &&
                    e.transicions.map((tr) => {
                      const b = clips.find((x) => x.id === tr.clipB);
                      if (!b || !dinsFinestra(b.inici - 1, b.inici + tr.durada + 1)) return null;
                      const sel = c.transicioSel === tr.id;
                      const w = Math.max(14, tr.durada * pps);
                      return (
                        <button
                          key={tr.id}
                          type="button"
                          aria-label={`Transició ${tr.tipus}, ${String(tr.durada).replace(".", ",")} s`}
                          title="Transició · doble clic per editar"
                          onPointerDown={(ev) => ev.stopPropagation()}
                          onClick={() => {
                            c.seleccionaTransicio(tr.id);
                          }}
                          onDoubleClick={() => {
                            c.seleccionaTransicio(tr.id);
                            c.setPestanya("transicio");
                          }}
                          className={`absolute z-[3] top-1/2 -translate-y-1/2 h-16 rounded-[2px] flex items-center justify-center ${FOCUS} ${sel ? "bg-accent text-white" : "bg-studio-4/95 text-studio-text-2 hover:text-studio-text"}`}
                          style={{ left: xDe(b.inici + tr.durada / 2) - w / 2, width: w }}
                        >
                          <ArrowLeftRight size={10} aria-hidden />
                        </button>
                      );
                    })}
                </div>
              </div>
            );
          })}

          {/* Destí d'arrossegament */}
          {desti && (
            <div
              className={`absolute z-20 pointer-events-none ${desti.tipus === "tall" ? "w-2 -ml-1 bg-accent" : "h-0 border-t border-accent"}`}
              style={desti.tipus === "tall" ? { left: AMPLE_CAPCALERA + xDe(desti.t), top: desti.y, height: desti.h } : { left: AMPLE_CAPCALERA + xDe(desti.t), top: desti.y + desti.h / 2, width: 48 }}
              aria-hidden
            />
          )}

          {/* Imantació */}
          <div ref={imantRef} className="absolute top-0 bottom-0 w-1 bg-accent z-40 pointer-events-none" style={{ display: "none" }} aria-hidden />

          {/* Capçal */}
          <div ref={capcal} className="absolute top-0 bottom-0 z-40 pointer-events-none" style={{ left: AMPLE_CAPCALERA, transform: `translateX(${rep.t * pps}px)` }} aria-hidden>
            <span className="absolute top-0 -left-4 w-[9px] h-[9px] bg-[#F2F2F2]" style={{ clipPath: "polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%)" }} />
            <span className="absolute top-0 bottom-0 left-0 w-1 bg-[#F2F2F2]" />
          </div>

          {menu && (
            <div className="absolute z-50" style={{ left: menu.x, top: menu.y }}>
              <MenuClip clipId={menu.clipId} onTanca={() => setMenu(null)} />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function MenuClip({ clipId, onTanca }: { clipId: string; onTanca: () => void }) {
  const c = useEditor();
  const ops = useOperacions();
  const f = trobaClip(c.e, clipId);
  if (!f) return null;
  const fes = (fn: () => void) => () => {
    fn();
    onTanca();
  };
  return (
    <Menu onTanca={onTanca} label="Accions del clip" className="left-0 top-0">
      <ItemMenu onClick={fes(() => ops.divideix())} drecera="Ctrl+K">
        Divideix al capçal
      </ItemMenu>
      <ItemMenu onClick={fes(() => ops.duplica([clipId]))} drecera="Ctrl+D">
        Duplica
      </ItemMenu>
      {f.clip.tipus === "video" && <ItemMenu onClick={fes(() => ops.congela())}>Congela el fotograma</ItemMenu>}
      <ItemMenu onClick={fes(() => c.alternaCarrils(clipId))} disabled={!Object.keys(f.clip.keyframes ?? {}).length} drecera="Alt+clic">
        Carrils de fotogrames clau
      </ItemMenu>
      <ItemMenu onClick={fes(() => ops.mouDePista(1))} drecera="Alt+↑">
        Mou a la pista de sobre
      </ItemMenu>
      <ItemMenu onClick={fes(() => ops.mouDePista(-1))} drecera="Alt+↓">
        Mou a la pista de sota
      </ItemMenu>
      {/* v3: accions del registre (menú de clip) */}
      {MENU_CLIP.filter((a) => a.disponible(f.clip, c)).map((a) => (
        <ItemMenu key={a.id} perill={a.perill} drecera={a.drecera} onClick={fes(() => a.executa(f.clip, c, ops))}>
          {a.nom}
        </ItemMenu>
      ))}
      <SeparadorMenu />
      <ItemMenu perill onClick={fes(() => ops.elimina([clipId]))} drecera="Supr">
        Elimina
      </ItemMenu>
    </Menu>
  );
}

const CapcaleraPista = memo(function CapcaleraPista({
  pista: p,
  etiqueta,
  menuDucking,
  setMenuDucking: posaMenu,
}: {
  pista: Pista;
  etiqueta: string;
  menuDucking: boolean;
  setMenuDucking: (pistaId: string | null) => void;
}) {
  const setMenuDucking = (v: boolean) => posaMenu(v ? p.id : null);
  const { ed, e, editable, obreGravacio } = useEditor();
  const canvia = (etiq: string, fn: (x: Pista) => void) => ed.canvia(etiq, (x) => actualitzaPista(x, p.id, fn));
  const esPrincipal = p.tipus === "video" && p.principal;
  const mini = "w-20 h-20 inline-flex items-center justify-center rounded-[4px] hover:bg-studio-4";
  // Els controls inactius només apareixen en passar-hi el ratolí (no ocupen lloc al nom)
  const visible = (actiu: boolean) => (actiu ? "text-accent" : "text-studio-text-3 hidden group-hover/cap:inline-flex group-focus-within/cap:inline-flex");
  return (
    <div className="group/cap sticky left-0 z-10 shrink-0 bg-studio-2 border-r border-studio-line flex items-center gap-4 pl-8 pr-4" style={{ width: AMPLE_CAPCALERA }}>
      <span className="font-mono text-[10px] text-studio-text-3 w-[18px] shrink-0">{etiqueta}</span>
      <span className="flex-1 min-w-0 text-[11px] text-studio-text-2 truncate" title={p.nom}>
        {esPrincipal ? "Principal" : p.nom}
      </span>
      <div className="flex items-center shrink-0">
        {p.tipus === "audio" && p.rol === "veu" && editable && (
          <button type="button" title="Grava veu en off" aria-label="Grava veu en off" onClick={() => obreGravacio(p.id)} className={`${mini} ${FOCUS} text-studio-text-3 hidden group-hover/cap:inline-flex group-focus-within/cap:inline-flex hover:text-danger`}>
            <Mic size={12} aria-hidden />
          </button>
        )}
        {p.tipus === "audio" && p.rol === "musica" && (
          <div className="relative">
            <button
              type="button"
              title={`Ducking ${e.ducking.activat ? `${e.ducking.reduccio} dB` : "desactivat"}`}
              aria-label="Ducking"
              aria-haspopup="menu"
              aria-expanded={menuDucking}
              onClick={() => setMenuDucking(!menuDucking)}
              className={`h-20 px-2 inline-flex items-center gap-1 rounded-[4px] hover:bg-studio-4 font-mono text-[10px] ${FOCUS} ${e.ducking.activat ? "text-accent" : "text-studio-text-3"}`}
            >
              {e.ducking.activat ? e.ducking.reduccio : "—"}
              <ChevronDown size={8} aria-hidden />
            </button>
            {menuDucking && (
              <Menu onTanca={() => setMenuDucking(false)} className="left-0 top-[22px] w-[220px] p-8" label="Ducking">
                <label className="flex items-center justify-between text-[11px] text-studio-text-2 mb-6">
                  Ducking automàtic
                  <input
                    type="checkbox"
                    className="accent-accent"
                    checked={e.ducking.activat}
                    onChange={(ev) => ed.canvia("Ducking", (x) => actualitzaEdicio(x, (y) => (y.ducking.activat = ev.target.checked)))}
                  />
                </label>
                <Lliscador
                  label="Reducció"
                  min={-30}
                  max={0}
                  pas={1}
                  decimals={0}
                  unitat="dB"
                  valor={e.ducking.reduccio}
                  onChange={(v) => ed.canvia("Ducking", (x) => actualitzaEdicio(x, (y) => (y.ducking.reduccio = v)), "ducking")}
                  onFinal={() => ed.tancaGrup()}
                />
              </Menu>
            )}
          </div>
        )}
        {/* v3 (C9, P3): solo a totes les pistes (Alt+clic: solo exclusiu) i silenci a les de vídeo i àudio */}
        <button
          type="button"
          aria-pressed={!!p.solo}
          title="Solo (Alt+clic: només aquesta)"
          aria-label="Solo"
          onClick={(ev) => (ev.altKey ? ed.canvia("Solo exclusiu", (x) => soloExclusiu(x, p.id)) : canvia("Solo", (x) => (x.solo = !p.solo)))}
          className={`${mini} ${FOCUS} ${visible(!!p.solo)}`}
        >
          <Headphones size={12} aria-hidden />
        </button>
        {p.tipus !== "grafics" && (
          <button type="button" aria-pressed={!!p.silenciada} title={p.silenciada ? "Activa el so" : "Silencia"} aria-label="Silencia la pista" onClick={() => canvia("Silencia la pista", (x) => (x.silenciada = !p.silenciada))} className={`${mini} ${FOCUS} ${visible(!!p.silenciada)}`}>
            {p.silenciada ? <VolumeX size={12} aria-hidden /> : <Volume2 size={12} aria-hidden />}
          </button>
        )}
        {p.tipus !== "audio" && (
          <button type="button" aria-pressed={!!p.oculta} title={p.oculta ? "Mostra" : "Amaga"} aria-label={p.oculta ? "Mostra la pista" : "Amaga la pista"} onClick={() => canvia(p.oculta ? "Mostra la pista" : "Amaga la pista", (x) => (x.oculta = !p.oculta))} className={`${mini} ${FOCUS} ${visible(!!p.oculta)}`}>
            {p.oculta ? <EyeOff size={12} aria-hidden /> : <Eye size={12} aria-hidden />}
          </button>
        )}
        <button type="button" aria-pressed={!!p.bloquejada} title={p.bloquejada ? "Desbloqueja" : "Bloqueja"} aria-label={p.bloquejada ? "Desbloqueja la pista" : "Bloqueja la pista"} onClick={() => canvia(p.bloquejada ? "Desbloqueja la pista" : "Bloqueja la pista", (x) => (x.bloquejada = !p.bloquejada))} className={`${mini} ${FOCUS} ${visible(!!p.bloquejada)}`}>
          {p.bloquejada ? <Lock size={12} aria-hidden /> : <Unlock size={12} aria-hidden />}
        </button>
      </div>
    </div>
  );
});

// ─── Bloc de clip (memoritzat) ────────────────────────────────────────────────

/**
 * Manegadors dels blocs: un objecte ESTABLE (no canvia entre renders) que
 * delega a la versió més recent de cada funció del Timeline. Així els blocs amb
 * `memo` només es tornen a pintar si canvien les seves dades.
 */
interface ManegadorsBloc {
  blocDown: (ev: React.PointerEvent, clipId: string, pistaId: string) => void;
  voraDown: (ev: React.PointerEvent, clipId: string, pistaId: string, costat: "inici" | "fi") => void;
  move: (ev: React.PointerEvent) => void;
  up: () => void;
  menu: (ev: React.MouseEvent, clipId: string) => void;
  tecla: (ev: React.KeyboardEvent, clipId: string) => void;
  volum: (clipId: string, de: { t: number }, a: { t: number; v: number }) => void;
  volumFinal: () => void;
}

const BlocClip = memo(function BlocClip({
  cl,
  pistaId,
  pistaTipus,
  musica,
  bloquejada,
  esPrincipal,
  h,
  pps,
  sel,
  recursos,
  editable,
  cursor,
  corba,
  vis0,
  m,
}: {
  cl: Clip;
  pistaId: string;
  pistaTipus: Pista["tipus"];
  musica: boolean;
  bloquejada: boolean;
  esPrincipal: boolean;
  h: number;
  pps: number;
  sel: boolean;
  recursos: Map<string, RecursDetall>;
  editable: boolean;
  cursor: string;
  corba: PuntCorba[] | null;
  /** px del bloc que queden a l'esquerra de la finestra renderitzada (etiqueta enganxada) */
  vis0: number;
  m: ManegadorsBloc;
}) {
  const d = duradaClip(cl);
  const w = Math.max(2, d * pps);
  const recurs = "recursId" in cl && cl.recursId ? recursos.get(cl.recursId) : undefined;
  const nom = nomClip(cl, recursos);
  const kfTemps = cl.keyframes ? Array.from(new Set(Object.values(cl.keyframes).flatMap((l) => l.map((k) => k.t)))) : [];
  const preparant = recurs && recurs.estat !== "LLEST";
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={sel}
      aria-label={`${nom}, ${formatTC(cl.inici)} a ${formatTC(cl.inici + d)}`}
      onPointerDown={(ev) => m.blocDown(ev, cl.id, pistaId)}
      onPointerMove={m.move}
      onPointerUp={m.up}
      onPointerCancel={m.up}
      onContextMenu={(ev) => m.menu(ev, cl.id)}
      onKeyDown={(ev) => m.tecla(ev, cl.id)}
      className={`group absolute top-2 rounded-[2px] overflow-hidden touch-none ${FOCUS} ${sel ? "ring-1 ring-accent z-[2]" : "ring-1 ring-black/30"} ${cursor || (bloquejada ? "cursor-not-allowed" : "cursor-grab active:cursor-grabbing")}`}
      // El cos dels clips de vídeo i àudio el pinta el llenç de la pista (LlencPista)
      style={{ left: cl.inici * pps, width: w, height: h, background: pintatAlLlenc(cl, recurs) ? "transparent" : cl.tipus === "color" ? cl.color : fonsBloc(cl), contain: "layout style size" }}
    >
      {recurs && cl.tipus === "imatge" && recurs.urls["proxy-imatge"] && !recurs.urls["proxy-imatge"].startsWith("sintetic:") && (
        <div className="absolute inset-0 opacity-80 bg-repeat-x" style={{ backgroundImage: `url("${recurs.urls["proxy-imatge"]}")`, backgroundSize: `auto ${h}px` }} aria-hidden />
      )}
      {recurs && cl.tipus === "video" && !esPrincipal && <span className="absolute inset-x-0 bottom-0 h-1 bg-black/40" aria-hidden />}
      {cl.tipus === "audio" && pistaTipus === "audio" && musica && corba && <CorbaDucking corba={corba} inici={cl.inici} durada={d} pps={pps} h={h} />}
      {(cl.tipus === "audio" || (cl.tipus === "video" && sel)) && (cl.keyframes?.volum?.length || sel) ? (
        <CorbaVolum kfs={cl.keyframes?.volum} base={cl.audio.volum} durada={d} pps={pps} h={h} editable={editable && sel} onMou={(de, a) => m.volum(cl.id, de, a)} onFinal={m.volumFinal} />
      ) : null}
      {cl.tipus === "adhesiu" && cl.emoji && (
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[13px] leading-none" aria-hidden>
          {cl.emoji}
        </span>
      )}
      {w > 28 && (
        <span
          className={`absolute top-2 left-4 max-w-[calc(100%-8px)] truncate text-[10px] leading-[14px] ${
            cl.tipus === "video" || cl.tipus === "fotograma" || cl.tipus === "imatge" ? "px-3 rounded-[2px] bg-black/55 text-studio-text" : "text-studio-text"
          } ${cl.tipus === "adhesiu" ? "left-[22px]" : ""}`}
          // Etiqueta enganxada a la vora esquerra visible quan el bloc comença fora de la vista
          style={vis0 > 0 && vis0 < w - 40 ? { left: vis0 + 4 } : undefined}
        >
          {preparant ? `${nom} · preparant` : nom}
          {"velocitat" in cl && cl.velocitat !== 1 ? <span className="font-mono text-studio-text-3"> {String(cl.velocitat).replace(".", ",")}×</span> : null}
        </span>
      )}
      {"recursId" in cl && cl.ranura && !cl.recursId && <span className="absolute inset-0 border border-dashed border-studio-text-3/60 rounded-[2px]" aria-hidden />}
      {kfTemps.map((t) => (
        <span key={t} className="absolute bottom-1 -ml-3 w-6 h-6 rotate-45 bg-accent/90 pointer-events-none" style={{ left: t * pps }} aria-hidden />
      ))}
      {sel && <span className="absolute inset-x-0 top-0 h-1 bg-trim pointer-events-none" aria-hidden />}
      {editable && !bloquejada && w > 14 && (
        <>
          <span
            className={`absolute inset-y-0 left-0 w-[8px] cursor-ew-resize ${sel ? "bg-trim" : "group-hover:bg-trim/60"}`}
            onPointerDown={(ev) => m.voraDown(ev, cl.id, pistaId, "inici")}
            onPointerMove={m.move}
            onPointerUp={m.up}
            aria-hidden
          />
          <span
            className={`absolute inset-y-0 right-0 w-[8px] cursor-ew-resize ${sel ? "bg-trim" : "group-hover:bg-trim/60"}`}
            onPointerDown={(ev) => m.voraDown(ev, cl.id, pistaId, "fi")}
            onPointerMove={m.move}
            onPointerUp={m.up}
            aria-hidden
          />
        </>
      )}
    </div>
  );
});

// ─── Regle en un llenç ────────────────────────────────────────────────────────

/**
 * Marques i codis de temps del regle pintats en un llenç enganxat a la vista
 * (sticky) que només cobreix el tros visible: abans eren fins a 2.000 elements
 * DOM que es refeien a cada render de la línia de temps.
 */
function RegleLlenc({ scroll, pps, durada }: { scroll: React.RefObject<HTMLDivElement>; pps: number; durada: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = scroll.current;
    const cv = ref.current;
    if (!el || !cv) return;
    let raf = 0;
    const pinta = () => {
      raf = 0;
      const W = Math.max(1, el.clientWidth - AMPLE_CAPCALERA);
      const H = ALT_REGLE;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr)) cv.width = Math.round(W * dpr);
      if (cv.height !== Math.round(H * dpr)) cv.height = Math.round(H * dpr);
      cv.style.width = `${W}px`;
      const ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const { major, menor } = pasRegle(pps);
      const x0 = el.scrollLeft;
      const tIni = Math.max(0, Math.floor(x0 / pps / menor) * menor);
      const tFi = Math.min(durada + 10, (x0 + W) / pps + menor);
      // Geist Mono (la mateixa que la resta de codis de temps), no la mono del sistema
      ctx.font = `10px ${getComputedStyle(cv).getPropertyValue("--font-geist-mono").trim() || "ui-monospace"}, ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textBaseline = "alphabetic";
      for (let i = 0, t = tIni; t <= tFi && i < 4000; i++, t = tIni + i * menor) {
        const tt = Math.round(t * 1000) / 1000;
        const x = Math.round(tt * pps - x0);
        const esMajor = Math.abs(tt / major - Math.round(tt / major)) < 1e-6;
        ctx.fillStyle = esMajor ? "#3D3D3D" : "#2E2E2E";
        ctx.fillRect(x, H - (esMajor ? 8 : 4), 1, esMajor ? 8 : 4);
        if (esMajor) {
          ctx.fillStyle = "#858585";
          ctx.fillText(formatTC(tt, major < 1 ? 1 : 0), x + 5, H - 8);
        }
      }
    };
    const programa = () => {
      if (!raf) raf = requestAnimationFrame(pinta);
    };
    pinta();
    void document.fonts?.ready.then(programa);
    el.addEventListener("scroll", programa, { passive: true });
    const ro = new ResizeObserver(programa);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", programa);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [scroll, pps, durada]);
  return <canvas ref={ref} className="sticky block pointer-events-none" style={{ left: AMPLE_CAPCALERA, height: ALT_REGLE }} aria-hidden />;
}
