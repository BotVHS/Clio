"use client";

/**
 * Visor d'una sessió del Parlament (Ple o comissió): vídeo del Canal
 * Parlament sincronitzat amb l'ordre del dia, la transcripció per
 * intervencions (foto, grup i càrrec de qui parla) i el temps de paraula.
 *
 * - Clic a un punt, a una intervenció, a un bloc de la transcripció o a la
 *   línia de temps → salta a aquell moment.
 * - «Segueix el vídeo»: el bloc que sona es ressalta i es manté a la vista;
 *   es pausa sol quan l'usuari es desplaça manualment.
 * - Enllaços profunds: ?t=SEGONS (o 12:34, 1h2m3s), ?punt=N i ?v=FONT.
 * - Dreceres: espai/K reprodueix o pausa, ←/J i →/L salten 10 s, / cerca.
 * - Sense vídeo reproduïble → mode lectura (la transcripció i la línia de
 *   temps es poden recórrer igualment) amb enllaç al Canal Parlament.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check, ChevronDown, ExternalLink, FileText, HardDrive, Keyboard, Link2, ListOrdered, Pause, Play, RotateCcw, RotateCw, SlidersHorizontal, Users, Video, VideoOff,
} from "lucide-react";
import { FilterSelect, IconButton, Popover, SegmentedControl } from "../ui";
import { VideoTimeline } from "../ui/viz";
import {
  aIntervencions, etiquetaPunt, formatT, nomPunt, hiHaTranscripcio, marquesPunts, ordenaSegments, parseT, prefereixMenysMoviment, puntA, resolPunts, segmentA,
  type PuntResolt,
} from "./logica";
import { OradorAvatar, OradorGrup } from "./Orador";
import { PanellIntervencions } from "./PanellIntervencions";
import { contextMenuDe, useMenuParlament } from "@/components/altaveu/rapid/MenuParlament";
import { PanellOrdre } from "./PanellOrdre";
import { PanellTranscripcio } from "./PanellTranscripcio";
import { CanviOrador } from "./CanviOrador";
import { PuntEnCurs } from "./PuntEnCurs";
import { Reproductor, useReproduible, type ReproductorHandle } from "./Reproductor";
import type { VisorOrador, VisorPle, VisorSegment } from "./tipus";

type Tab = "ordre" | "transcripcio" | "intervencions";
const VELOCITATS = [1, 1.25, 1.5, 2];
const SALT = 10;

interface Filtre {
  grups: Set<string>;
  orador: string;
  nostres: boolean;
}

const clauGrup = (o: VisorOrador | undefined) => (o?.govern ? "__govern" : o?.grup?.label ?? "__altres");

export function PleVisor({
  ple,
  cambra,
  correccioOradors,
  className = "",
}: {
  ple: VisorPle;
  /** Membres de la cambra i majoria (barra de vots): 135/68 al Ple */
  cambra?: { total: number; majoria?: number };
  /** Permet corregir l'orador de les intervencions de la transcripció pròpia */
  correccioOradors?: { apiBase: string; sessioId: string };
  className?: string;
}) {
  const uid = useId();
  const [canviOrador, setCanviOrador] = useState<VisorSegment | null>(null);
  const oradors = useMemo(() => new Map(ple.oradors.map((o) => [o.clau, o])), [ple.oradors]);
  const fonts = useMemo(() => new Map(ple.fonts.map((f) => [f.id, f])), [ple.fonts]);
  const segs = useMemo(() => ordenaSegments(ple), [ple]);
  const punts = useMemo(() => resolPunts(ple, segs), [ple, segs]);
  const ambText = useMemo(() => hiHaTranscripcio(segs), [segs]);

  const [fontId, setFontId] = useState<string>(ple.fonts[0]?.id ?? segs[0]?.fontId ?? "");
  // Còpia local (Drive) que no es pot reproduir → HLS del Canal com a alternativa
  const [alternatives, setAlternatives] = useState<Set<string>>(new Set());
  const fontBase = fonts.get(fontId);
  const font = useMemo(
    () => (fontBase && alternatives.has(fontBase.id) && fontBase.urlAlternativa ? { ...fontBase, url: fontBase.urlAlternativa, tipus: "hls" as const, local: false } : fontBase),
    [fontBase, alternatives],
  );
  const [temps, setTemps] = useState(0);
  const [reproduint, setReproduint] = useState(false);
  const [durades, setDurades] = useState<Record<string, number>>({});
  const [errors, setErrors] = useState<Set<string>>(new Set());
  const [segueix, setSegueix] = useState(true);
  const [cercaActiva, setCercaActiva] = useState(false);
  const [tab, setTab] = useState<Tab>(ambText ? "transcripcio" : segs.length ? "intervencions" : "ordre");
  const [filtre, setFiltre] = useState<Filtre>({ grups: new Set(), orador: "", nostres: false });
  const [destacatSeg, setDestacatSeg] = useState<string | null>(null);
  const [destacatPunt, setDestacatPunt] = useState<string | null>(null);
  const [avis, setAvis] = useState("");
  const [velocitat, setVelocitat] = useState(1);
  const [videoAmagat, setVideoAmagat] = useState(false);
  const [saltNonce, setSaltNonce] = useState(0);

  const playerRef = useRef<ReproductorHandle>(null);
  const llistaRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const [filtresOberts, setFiltresOberts] = useState(false);
  const pendent = useRef<{ t: number; play: boolean } | null>(null);

  const reproduibleNav = useReproduible(font);
  const lectura = reproduibleNav === false || errors.has(fontId) || !font;

  // ── Derivats de la posició ──
  const segsFont = useMemo(() => segs.filter((s) => s.fontId === fontId), [segs, fontId]);
  const idxActiu = useMemo(() => segmentA(segsFont, temps), [segsFont, temps]);
  const segActiu = idxActiu >= 0 ? segsFont[idxActiu] : null;
  const oradorActiu = segActiu ? oradors.get(segActiu.oradorClau) : undefined;
  const puntActual = useMemo(() => puntA(punts, fontId, temps), [punts, fontId, temps]);
  const durada = durades[fontId] ?? font?.durada ?? segsFont.reduce((m, s) => Math.max(m, s.fi), 0);
  const rellotge = !!font?.horaInici;

  // ── Filtres ──
  const visibles = useMemo(() => {
    const { grups, orador, nostres } = filtre;
    if (!grups.size && !orador && !nostres) return segs;
    return segs.filter((s) => {
      const o = oradors.get(s.oradorClau);
      if (nostres && !o?.propi) return false;
      if (orador && s.oradorClau !== orador) return false;
      if (grups.size && !grups.has(clauGrup(o))) return false;
      return true;
    });
  }, [segs, oradors, filtre]);
  const filtreActiu = filtre.grups.size > 0 || !!filtre.orador || filtre.nostres;
  const netejaFiltre = useCallback(() => setFiltre({ grups: new Set(), orador: "", nostres: false }), []);

  const oradorsPerPunt = useMemo(() => {
    const m = new Map<string, VisorOrador[]>();
    for (const s of segs) {
      if (s.punt === null || s.punt === undefined) continue;
      const k = s.punt;
      const l = m.get(k) ?? [];
      const o = oradors.get(s.oradorClau);
      if (o && !l.some((x) => x.clau === o.clau)) l.push(o);
      m.set(k, l);
    }
    return m;
  }, [segs, oradors]);
  const infoPunt = useCallback(
    (clau: string) => {
      const p = punts.find((x) => x.clau === clau);
      return p ? { label: etiquetaPunt(p), nom: nomPunt(p), titol: p.titol } : null;
    },
    [punts],
  );

  // ── Desplaçament de la pàgina: el contingut flueix amb el scroll de la finestra ──
  // Es deixa lloc per a la capçalera de l'app (escriptori) o per al vídeo enganxat (mòbil).
  const margeSuperior = useCallback(() => {
    const st = stickyRef.current;
    if (st && getComputedStyle(st).position === "sticky") return st.getBoundingClientRect().bottom;
    return window.matchMedia("(min-width: 1024px)").matches ? 68 : 60;
  }, []);
  const desplaca = useCallback(
    (id: string) => {
      requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (!el) return;
        const behavior: ScrollBehavior = prefereixMenysMoviment() ? "auto" : "smooth";
        const dalt = margeSuperior();
        const lloc = window.innerHeight - dalt;
        // Escriptori: la fila queda a una cinquena part de l'espai visible; mòbil: just sota el vídeo
        const aire = window.matchMedia("(min-width: 1024px)").matches ? Math.min(lloc * 0.2, 160) : 8;
        window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - dalt - aire), behavior });
      });
    },
    [margeSuperior],
  );

  // ── Salts ──
  const salta = useCallback(
    (fId: string, t: number, opts: { play?: boolean; segueix?: boolean } = {}) => {
      const play = opts.play ?? true;
      const tt = Math.max(0, t);
      setTemps(tt);
      if (opts.segueix !== false) setSaltNonce((n) => n + 1);
      if (fId !== fontId || !playerRef.current) {
        // El reproductor encara no existeix (o canvia de font): s'aplica quan es munti
        pendent.current = { t: tt, play };
        if (fId !== fontId) setFontId(fId);
        return;
      }
      playerRef.current.seek(tt, play);
    },
    [fontId],
  );

  // Salt pendent després de canviar de font o quan el reproductor ja és a punt
  useEffect(() => {
    const p = pendent.current;
    if (!p || !playerRef.current) return;
    pendent.current = null;
    playerRef.current.seek(p.t, p.play);
  }, [fontId, reproduibleNav]);

  const saltaSeg = useCallback(
    (s: VisorSegment) => {
      salta(s.fontId, s.inici, { segueix: false });
      setSegueix(true);
    },
    [salta],
  );
  // Menú contextual d'una intervenció: «Crea un clip…» a Altaveu (còpia local del vídeo)
  const nomSeg = useCallback((s: VisorSegment) => oradors.get(s.oradorClau)?.nom ?? s.oradorClau, [oradors]);
  const menuAltaveu = useMenuParlament<VisorSegment>({ fonts, nomDe: nomSeg, onSalta: saltaSeg });
  const onMenuSeg = useCallback((s: VisorSegment, e: React.MouseEvent) => contextMenuDe(s, menuAltaveu.obre)(e), [menuAltaveu.obre]);
  const saltaPunt = useCallback(
    (p: PuntResolt) => {
      if (p.iniciR === null || !p.fontIdR) return;
      salta(p.fontIdR, p.iniciR);
      setDestacatPunt(p.clau);
    },
    [salta],
  );
  const nudge = useCallback((d: number) => salta(fontId, Math.min(durada || Infinity, temps + d), { play: !lectura && reproduint }), [salta, fontId, durada, temps, lectura, reproduint]);
  const toggle = useCallback(() => playerRef.current?.toggle(), []);

  // ── Segueix el vídeo ──
  // Es desplaça quan sona un bloc nou (si se segueix el vídeo) o després d'un salt explícit
  const ultimSalt = useRef(0);
  const segActiuId = segActiu?.id ?? null;
  const puntActualOrdre = puntActual?.clau ?? null;
  useEffect(() => {
    const salt = saltNonce !== ultimSalt.current;
    ultimSalt.current = saltNonce;
    if (cercaActiva || (!salt && !(segueix && reproduint))) return;
    if (tab === "transcripcio" && segActiuId && visibles.some((s) => s.id === segActiuId)) desplaca(`visor-seg-${segActiuId}`);
    else if (tab === "ordre" && puntActualOrdre) desplaca(`visor-punt-${puntActualOrdre}`);
  }, [segActiuId, puntActualOrdre, segueix, reproduint, saltNonce, tab, cercaActiva, visibles, desplaca]);

  // Desplaçament manual sobre el contingut mentre es reprodueix → deixa de seguir
  useEffect(() => {
    const box = llistaRef.current;
    if (!box) return;
    const atura = () => {
      if (segueix && reproduint) setSegueix(false);
    };
    box.addEventListener("wheel", atura, { passive: true });
    box.addEventListener("touchmove", atura, { passive: true });
    return () => {
      box.removeEventListener("wheel", atura);
      box.removeEventListener("touchmove", atura);
    };
  }, [segueix, reproduint]);

  // Ressaltats temporals
  useEffect(() => {
    if (!destacatSeg) return;
    const t = window.setTimeout(() => setDestacatSeg(null), 6000);
    return () => window.clearTimeout(t);
  }, [destacatSeg]);
  useEffect(() => {
    if (!destacatPunt) return;
    const t = window.setTimeout(() => setDestacatPunt(null), 6000);
    return () => window.clearTimeout(t);
  }, [destacatPunt]);
  useEffect(() => {
    if (!avis) return;
    const t = window.setTimeout(() => setAvis(""), 2500);
    return () => window.clearTimeout(t);
  }, [avis]);

  // ── Enllaços profunds (?t, ?punt, ?v) ──
  const deepLink = useRef(false);
  useEffect(() => {
    if (deepLink.current) return;
    deepLink.current = true;
    const sp = new URLSearchParams(window.location.search);
    const v = sp.get("v");
    const fId = v && fonts.has(v) ? v : fontId;
    const punt = sp.get("punt");
    const t = parseT(sp.get("t"));
    if (punt) {
      const p = punts.find((x) => String(x.ordre) === punt) ?? punts.find((x) => x.clau === punt);
      if (p) {
        setTab("ordre");
        setDestacatPunt(p.clau);
        if (p.iniciR !== null && p.fontIdR) salta(p.fontIdR, p.iniciR, { play: false });
        else desplaca(`visor-punt-${p.clau}`);
        return;
      }
    }
    if (t !== null) {
      const sf = segs.filter((s) => s.fontId === fId);
      const i = segmentA(sf, t, Number.POSITIVE_INFINITY);
      if (i >= 0) {
        setDestacatSeg(sf[i].id);
        if (ambText) setTab("transcripcio");
      }
      salta(fId, t, { play: false });
      return;
    }
    // Sense enllaç: es situa on comença la sessió (els vídeos del Canal solen tenir uns minuts previs)
    const off = fonts.get(fontId)?.offsetInici ?? 0;
    if (off > 0) salta(fontId, off, { play: false, segueix: false });
  },[fonts, fontId, punts, segs, ambText, salta, desplaca]);

  // ── Copia l'enllaç ──
  const copia = useCallback(
    async (fId: string, t: number) => {
      const url = new URL(window.location.href);
      url.searchParams.set("t", String(Math.floor(t)));
      url.searchParams.delete("punt");
      if (ple.fonts.length > 1) url.searchParams.set("v", fId);
      else url.searchParams.delete("v");
      try {
        await navigator.clipboard.writeText(url.toString());
        setAvis(`Enllaç copiat al minut ${formatT(t)}`);
      } catch {
        setAvis("No s'ha pogut copiar l'enllaç");
      }
    },
    [ple.fonts.length],
  );
  const copiaSeg = useCallback((s: VisorSegment) => void copia(s.fontId, s.inici), [copia]);

  // ── Dreceres de teclat ──
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;
      const interactiu = !!el?.closest("button, a, [role=tab], [data-seg]");
      const k = e.key.toLowerCase();
      if (k === "/") {
        e.preventDefault();
        setTab("transcripcio");
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>("[data-visor-cerca]")?.focus());
        return;
      }
      if ((k === " " && !interactiu && tag !== "VIDEO") || k === "k") {
        if (lectura) return;
        e.preventDefault();
        toggle();
      } else if ((k === "arrowleft" && !interactiu && tag !== "VIDEO") || k === "j") {
        e.preventDefault();
        nudge(-SALT);
      } else if ((k === "arrowright" && !interactiu && tag !== "VIDEO") || k === "l") {
        e.preventDefault();
        nudge(SALT);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lectura, toggle, nudge]);

  // ── Opcions de filtre ──
  const grupsOpc = useMemo(() => {
    const m = new Map<string, { key: string; label: string; color: string; propi: boolean; n: number }>();
    for (const s of segs) {
      const o = oradors.get(s.oradorClau);
      const key = clauGrup(o);
      const x = m.get(key) ?? { key, label: o?.govern ? "Govern" : o?.grup?.label ?? "Mesa i altres", color: o?.govern ? "#475569" : o?.grup?.color ?? "#94a3b8", propi: !!o?.grup?.propi, n: 0 };
      x.n++;
      m.set(key, x);
    }
    return Array.from(m.values()).sort((a, b) => b.n - a.n);
  }, [segs, oradors]);
  const oradorsOpc = useMemo(() => {
    const presents = new Set(segs.map((s) => s.oradorClau));
    return ple.oradors.filter((o) => presents.has(o.clau)).sort((a, b) => a.nom.localeCompare(b.nom, "ca"));
  }, [segs, ple.oradors]);
  const nNostres = useMemo(() => segs.filter((s) => oradors.get(s.oradorClau)?.propi).length, [segs, oradors]);

  const nFiltresDetall = filtre.grups.size + (filtre.orador ? 1 : 0);
  const filtres = (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-6">
        {nNostres > 0 && (
          <button
            type="button"
            aria-pressed={filtre.nostres}
            onClick={() => setFiltre((f) => ({ ...f, nostres: !f.nostres }))}
            className={`inline-flex items-center gap-5 h-[32px] px-10 rounded-pill border text-[12px] font-bold transition-colors motion-reduce:transition-none ${
              filtre.nostres ? "bg-amber-500 border-amber-500 text-white" : "bg-surface border-amber-300 text-amber-800 hover:bg-amber-50"
            }`}
          >
            Només els nostres <span className="tabular-nums font-semibold opacity-80">{nNostres}</span>
          </button>
        )}
        <button
          type="button"
          aria-expanded={filtresOberts}
          aria-controls={`${uid}-filtres`}
          onClick={() => setFiltresOberts((v) => !v)}
          className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] font-semibold transition-colors ${
            nFiltresDetall ? "border-brand/30 bg-brand-light text-brand" : "border-border bg-surface text-text-secondary hover:text-text-primary"
          }`}
        >
          <SlidersHorizontal size={13} aria-hidden />
          Grup i orador
          {nFiltresDetall > 0 && <span className="min-w-[18px] h-[18px] px-4 rounded-full bg-brand text-white text-[10.5px] font-bold inline-flex items-center justify-center tabular-nums">{nFiltresDetall}</span>}
          <ChevronDown size={12} className={`transition-transform motion-reduce:transition-none ${filtresOberts ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {filtreActiu && (
          <button type="button" onClick={netejaFiltre} className="h-[32px] px-4 text-[12px] font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary">
            Mostra-ho tot
          </button>
        )}
        {filtreActiu && <span className="ml-auto text-[11.5px] text-text-tertiary tabular-nums">{visibles.length} de {segs.length}</span>}
      </div>
      {filtresOberts && (
        <div id={`${uid}-filtres`} className="flex flex-wrap items-center gap-6 pt-2">
          <div role="group" aria-label="Filtra per grup" className="contents">
            {grupsOpc.map((g) => {
              const on = filtre.grups.has(g.key);
              return (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setFiltre((f) => {
                      const n = new Set(f.grups);
                      if (on) n.delete(g.key);
                      else n.add(g.key);
                      return { ...f, grups: n };
                    })
                  }
                  className={`inline-flex items-center gap-5 h-[30px] px-9 rounded-pill border text-[12px] font-semibold transition-colors motion-reduce:transition-none ${
                    on ? "bg-text-primary border-text-primary text-white" : g.propi ? "bg-amber-50/60 border-amber-300 text-text-primary" : "bg-surface border-border text-text-secondary hover:text-text-primary"
                  }`}
                >
                  <span className="w-[8px] h-[8px] rounded-full" style={{ background: g.color }} aria-hidden />
                  {g.label}
                  <span className={`tabular-nums font-medium ${on ? "text-white/70" : "text-text-tertiary"}`}>{g.n}</span>
                </button>
              );
            })}
          </div>
          {oradorsOpc.length > 1 && (
            <FilterSelect label="Filtra per orador" value={filtre.orador} onChange={(v) => setFiltre((f) => ({ ...f, orador: v }))} active={!!filtre.orador} className="w-full sm:w-auto sm:max-w-[240px]">
              <option value="">Tots els oradors</option>
              {oradorsOpc.map((o) => (
                <option key={o.clau} value={o.clau}>
                  {o.nom}
                </option>
              ))}
            </FilterSelect>
          )}
        </div>
      )}
    </div>
  );
  const buitAccio = filtreActiu ? (
    <button type="button" onClick={netejaFiltre} className="h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary hover:border-slate-300">
      Treu els filtres
    </button>
  ) : undefined;

  const tabs: Array<{ key: Tab; label: string; icon: React.ReactNode; count: number; disabled?: boolean }> = [
    { key: "ordre", label: "Ordre del dia", icon: <ListOrdered size={14} aria-hidden />, count: punts.length },
    { key: "transcripcio", label: "Transcripció", icon: <FileText size={14} aria-hidden />, count: ambText ? visibles.length : 0, disabled: !ambText },
    { key: "intervencions", label: "Intervencions", icon: <Users size={14} aria-hidden />, count: visibles.length, disabled: segs.length === 0 },
  ];
  const tabsActius = tabs.filter((t) => !t.disabled);
  function onTabKey(e: React.KeyboardEvent) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const i = tabsActius.findIndex((t) => t.key === tab);
    const n = tabsActius.length;
    const next = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    canviaTab(tabsActius[next].key);
    requestAnimationFrame(() => document.getElementById(`${uid}-tab-${tabsActius[next].key}`)?.focus());
  }
  /** Canvia de pestanya; si ja s'ha baixat més enllà de l'inici del contingut, hi torna. */
  function canviaTab(k: Tab) {
    setTab(k);
    const col = llistaRef.current;
    if (!col) return;
    const dalt = margeSuperior();
    const top = col.getBoundingClientRect().top;
    if (top < dalt) window.scrollTo({ top: Math.max(0, top + window.scrollY - dalt - 8), behavior: "auto" });
  }

  const puntsAmbTemps = useMemo(() => punts.filter((p) => p.iniciR !== null && p.fontIdR), [punts]);
  const puntCard = puntActual ?? puntsAmbTemps.find((p) => p.fontIdR === fontId) ?? null;
  const iCard = puntCard ? puntsAmbTemps.indexOf(puntCard) : -1;
  const intervencionsFont = useMemo(() => aIntervencions(segsFont, oradors), [segsFont, oradors]);
  const marques = useMemo(() => marquesPunts(punts, fontId), [punts, fontId]);
  const canal = font?.canalUrl ?? ple.canalUrl ?? null;
  const tornaVisible = !segueix && reproduint && !!segActiu && tab === "transcripcio";

  const tabActiu = tabs.find((t) => t.key === tab) ?? tabs[0];
  const recompte =
    tab === "ordre"
      ? `${punts.length} ${punts.length === 1 ? "punt" : "punts"}`
      : `${visibles.length}${filtreActiu ? ` de ${segs.length}` : ""} ${(filtreActiu ? segs.length : visibles.length) === 1 ? "intervenció" : "intervencions"}`;
  const velocitatText = `${String(velocitat).replace(".", ",")}×`;

  return (
    <div className={`flex flex-col gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-x-20 lg:items-start ${className}`}>
      {/* ── Columna lateral: vídeo enganxat (a dalt a mòbil; a la dreta a escriptori), línia de temps i punt en curs ── */}
      <div
        className="contents lg:flex lg:flex-col lg:gap-12 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] min-w-0"
      >
        <div ref={stickyRef} className={`${lectura ? "" : "sticky top-[52px]"} lg:static z-20 -mx-16 sm:mx-0 lg:shrink-0`}>
          <div className="bg-surface sm:rounded-card border-y sm:border border-border shadow-card-md overflow-hidden">
            {lectura ? (
              <ModeLectura teFont={!!font?.url} canal={canal} temps={temps} amagat={videoAmagat} />
            ) : (
              <div className={videoAmagat ? "max-h-0 overflow-hidden" : ""}>
                {font && reproduibleNav !== null ? (
                  <Reproductor
                    ref={playerRef}
                    font={font}
                    titol={`Vídeo: ${ple.titol}${ple.fonts.length > 1 ? ` (${font.titol})` : ""}`}
                    onTime={setTemps}
                    onPlaying={setReproduint}
                    onDurada={(d) => setDurades((m) => (m[fontId] === d ? m : { ...m, [fontId]: d }))}
                    onNoReproduible={() => {
                      if (font.local && font.urlAlternativa && !alternatives.has(fontId)) setAlternatives((a) => new Set(a).add(fontId));
                      else setErrors((e) => new Set(e).add(fontId));
                    }}
                  />
                ) : (
                  <div className="aspect-video w-full bg-slate-900 animate-pulse motion-reduce:animate-none" aria-hidden />
                )}
              </div>
            )}

            {/* Barra d'estat: qui parla i minut */}
            <div className="flex items-center gap-8 px-10 sm:px-12 pt-8 pb-4 min-h-[44px]">
              <div className="flex items-center gap-8 min-w-0 flex-1" aria-live="polite" aria-atomic="true">
                {segActiu ? (
                  <>
                    <OradorAvatar orador={oradorActiu} size={28} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-6 min-w-0">
                        <span className="text-[13px] font-semibold text-text-primary truncate">{oradorActiu?.nom ?? segActiu.oradorClau}</span>
                        <OradorGrup orador={oradorActiu} />
                      </p>
                      <p className="text-[11px] text-text-secondary truncate">
                        {puntActual ? `${nomPunt(puntActual)} · ${puntActual.titol}` : oradorActiu?.carrec ?? segActiu.actuacio ?? ""}
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="text-[12px] text-text-secondary truncate">
                    {puntActual ? `${nomPunt(puntActual)} · ${puntActual.titol}` : lectura ? "Tria un moment a la transcripció o a la línia de temps" : "Prem un punt o una intervenció per anar-hi"}
                  </p>
                )}
              </div>
              <span className="tabular-nums text-[12px] text-text-secondary whitespace-nowrap shrink-0">
                <span className="font-semibold text-text-primary">{formatT(temps)}</span>
                {durada > 0 && <span className="hidden min-[400px]:inline"> / {formatT(durada)}</span>}
              </span>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-2 sm:gap-4 px-6 sm:px-8 pb-6">
              <IconButton label={`Enrere ${SALT} segons (J)`} onClick={() => nudge(-SALT)} size={32}>
                <RotateCcw size={15} />
              </IconButton>
              {!lectura && (
                <button
                  type="button"
                  onClick={toggle}
                  aria-label={reproduint ? "Pausa (K)" : "Reprodueix (K)"}
                  title={reproduint ? "Pausa (K)" : "Reprodueix (K)"}
                  className="w-[34px] h-[34px] rounded-full bg-brand text-white inline-flex items-center justify-center shrink-0 hover:bg-brand-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand"
                >
                  {reproduint ? <Pause size={14} className="fill-white" aria-hidden /> : <Play size={14} className="fill-white ml-[2px]" aria-hidden />}
                </button>
              )}
              <IconButton label={`Endavant ${SALT} segons (L)`} onClick={() => nudge(SALT)} size={32}>
                <RotateCw size={15} />
              </IconButton>
              {!lectura && (
                <button
                  type="button"
                  onClick={() => {
                    const v = VELOCITATS[(VELOCITATS.indexOf(velocitat) + 1) % VELOCITATS.length];
                    setVelocitat(v);
                    playerRef.current?.setRate(v);
                  }}
                  aria-label={`Velocitat de reproducció: ${velocitatText}`}
                  title="Velocitat de reproducció"
                  className="hidden min-[400px]:inline-flex items-center justify-center h-[32px] min-w-[38px] px-6 rounded-small text-[12px] font-semibold tabular-nums text-text-secondary hover:bg-background hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  {velocitatText}
                </button>
              )}
              <IconButton label="Copia l'enllaç a aquest moment" onClick={() => void copia(fontId, temps)} size={32}>
                {avis.startsWith("Enllaç") ? <Check size={15} className="text-emerald-600" /> : <Link2 size={15} />}
              </IconButton>
              <span className="hidden lg:inline-flex">
                <Popover
                  align="right"
                  width={260}
                  trigger={(open, t) => (
                    <IconButton label="Dreceres de teclat" onClick={t} aria-expanded={open} size={32}>
                      <Keyboard size={15} />
                    </IconButton>
                  )}
                >
                  {() => <Dreceres />}
                </Popover>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={segueix}
                onClick={() => setSegueix((v) => !v)}
                className="ml-auto inline-flex items-center gap-6 h-[32px] px-6 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <span className={`relative w-[26px] h-[16px] rounded-full transition-colors motion-reduce:transition-none ${segueix ? "bg-brand" : "bg-slate-300"}`} aria-hidden>
                  <span className={`absolute top-[2px] w-[12px] h-[12px] rounded-full bg-white shadow-card transition-[left] motion-reduce:transition-none ${segueix ? "left-[12px]" : "left-[2px]"}`} />
                </span>
                <span className="min-[420px]:hidden">Segueix</span>
                <span className="hidden min-[420px]:inline">Segueix el vídeo</span>
              </button>
              {!lectura && (
                <IconButton label={videoAmagat ? "Mostra el vídeo" : "Amaga el vídeo"} onClick={() => setVideoAmagat((v) => !v)} size={32} className="lg:hidden">
                  {videoAmagat ? <Video size={15} /> : <VideoOff size={15} />}
                </IconButton>
              )}
            </div>

            {/* Còpia local del vídeo al Drive */}
            {font?.local && (
              <div className="flex items-center px-10 sm:px-12 py-6 border-t border-border">
                {font.driveHref ? (
                  <a
                    href={font.driveHref}
                    className="inline-flex items-center gap-5 min-h-[24px] text-[11px] font-medium text-text-secondary hover:text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
                    title="Obre el fitxer al Drive"
                  >
                    <HardDrive size={12} className="text-text-tertiary" aria-hidden /> Vídeo desat al Drive
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-5 min-h-[24px] text-[11px] font-medium text-text-secondary">
                    <HardDrive size={12} className="text-text-tertiary" aria-hidden /> Vídeo desat al Drive
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-12 min-w-0 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:-mx-4 lg:px-4 lg:pb-4">
          {/* Línia de temps */}
          <section aria-labelledby={`${uid}-lt`} className="bg-surface rounded-card border border-border shadow-card px-12 sm:px-14 py-12 min-w-0">
            <div className="flex flex-wrap items-center gap-8 mb-10">
              <h3 id={`${uid}-lt`} className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">
                Línia de temps
              </h3>
              {canal && (
                <a href={canal} target="_blank" rel="noreferrer" className="inline-flex items-center gap-4 h-[28px] text-[12px] font-medium text-brand hover:underline underline-offset-2">
                  Canal Parlament <ExternalLink size={11} aria-hidden />
                </a>
              )}
              {ple.fonts.length > 1 && (
                <SegmentedControl
                  size="sm"
                  label="Fragment del vídeo"
                  value={fontId}
                  onChange={(v) => {
                    setFontId(v);
                    setTemps(0);
                    setReproduint(false);
                  }}
                  options={ple.fonts.map((f) => ({ value: f.id, label: f.horaInici ? `${f.titol} · ${f.horaInici.slice(0, 5)}` : f.titol }))}
                  className="max-w-full overflow-x-auto hide-scrollbar"
                />
              )}
            </div>
            <VideoTimeline
              key={fontId}
              intervencions={intervencionsFont}
              durada={durada || undefined}
              current={temps}
              onSeek={(s, it) => {
                salta(fontId, s);
                if (it) setDestacatSeg(it.id);
              }}
              horaInici={font?.horaInici}
              punts={marques}
            />
          </section>

          {puntCard && (
            <PuntEnCurs
              className="hidden lg:block"
              punt={puntCard}
              enCurs={!!puntActual}
              anterior={iCard > 0 ? puntsAmbTemps[iCard - 1] : null}
              seguent={iCard >= 0 && iCard < puntsAmbTemps.length - 1 ? puntsAmbTemps[iCard + 1] : null}
              oradors={oradorsPerPunt.get(puntCard.clau) ?? []}
              onSalta={saltaPunt}
              cambra={cambra}
            />
          )}
        </div>
      </div>

      {/* ── Columna principal: pestanyes i contingut, amb el scroll de la pàgina ── */}
      <div ref={llistaRef} className="lg:col-start-1 lg:row-start-1 min-w-0 space-y-12">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
          <div
            role="tablist"
            aria-label="Vistes de la sessió"
            onKeyDown={onTabKey}
            className="flex w-full sm:w-auto sm:inline-flex p-2 rounded-small bg-slate-100 border border-border overflow-x-auto hide-scrollbar"
          >
            {tabs.map((t) => {
              const on = tab === t.key;
              return (
                <button
                  key={t.key}
                  id={`${uid}-tab-${t.key}`}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-controls={`${uid}-panel-${t.key}`}
                  tabIndex={on ? 0 : -1}
                  disabled={t.disabled}
                  onClick={() => canviaTab(t.key)}
                  title={t.disabled ? (t.key === "transcripcio" ? "Aquesta sessió encara no té transcripció" : "Encara no hi ha intervencions") : undefined}
                  className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-6 h-[32px] px-10 sm:px-12 rounded-[6px] text-[12px] whitespace-nowrap transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:opacity-40 disabled:cursor-not-allowed ${
                    on ? "bg-surface text-text-primary font-semibold shadow-card" : "text-text-secondary hover:text-text-primary font-medium"
                  }`}
                >
                  <span className={`hidden min-[420px]:inline-flex ${on ? "text-brand" : ""}`}>{t.icon}</span>
                  {t.label}
                  {t.count > 0 && <span className="hidden sm:inline text-[11px] font-medium tabular-nums text-text-tertiary">{t.count}</span>}
                </button>
              );
            })}
          </div>
          <span className="hidden sm:inline text-[11px] text-text-tertiary">Clica un punt, una intervenció o la línia de temps per anar a aquell moment</span>
        </div>

        <section aria-labelledby={`${uid}-contingut-titol`} className="relative min-w-0 bg-surface border border-border rounded-card shadow-card">
          <div className="flex flex-wrap items-center gap-8 px-12 sm:px-16 py-10 border-b border-border">
            <h3 id={`${uid}-contingut-titol`} className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">
              {tabActiu.label} <span className="tabular-nums font-semibold normal-case tracking-normal text-text-tertiary">· {recompte}</span>
            </h3>
            {tab !== "ordre" && ple.transcripcio?.provisional && (
              <span className="inline-flex items-center h-[20px] px-6 rounded-pill border border-amber-200 bg-amber-50 text-[10.5px] font-semibold text-amber-800">Versió provisional</span>
            )}
          </div>

          <div id={`${uid}-panel-ordre`} role="tabpanel" aria-labelledby={`${uid}-tab-ordre`} hidden={tab !== "ordre"}>
            <PanellOrdre
              punts={punts}
              fonts={fonts}
              actual={puntActual?.clau ?? null}
              destacat={destacatPunt}
              reproduint={reproduint}
              oradorsPerPunt={oradorsPerPunt}
              rellotge={rellotge}
              onSalta={saltaPunt}
              segments={segs}
              oradors={oradors}
              onSaltaSeg={saltaSeg}
            />
          </div>
          {ambText && (
            <div id={`${uid}-panel-transcripcio`} role="tabpanel" aria-labelledby={`${uid}-tab-transcripcio`} hidden={tab !== "transcripcio"}>
              <PanellTranscripcio
                segments={visibles}
                oradors={oradors}
                fonts={fonts}
                infoPunt={infoPunt}
                actiuId={segActiu?.id ?? null}
                destacatId={destacatSeg}
                rellotge={rellotge}
                filtres={filtres}
                buitAccio={buitAccio}
                onSalta={saltaSeg}
                onCopia={copiaSeg}
                onCercaActiva={setCercaActiva}
                desplaca={desplaca}
                onMenu={onMenuSeg}
                onCanviaOrador={correccioOradors ? setCanviOrador : undefined}
              />
              {ple.transcripcio && (
                <p className="px-12 sm:px-16 py-12 text-[11.5px] text-text-tertiary">
                  Font:{" "}
                  {ple.transcripcio.href ? (
                    <a href={ple.transcripcio.href} target="_blank" rel="noreferrer" className="font-medium text-text-secondary underline underline-offset-2 hover:text-text-primary">
                      {ple.transcripcio.label}
                    </a>
                  ) : (
                    ple.transcripcio.label
                  )}
                  {ple.transcripcio.provisional && " · versió provisional, pot contenir errors"}
                </p>
              )}
            </div>
          )}
          {segs.length > 0 && (
            <div id={`${uid}-panel-intervencions`} role="tabpanel" aria-labelledby={`${uid}-tab-intervencions`} hidden={tab !== "intervencions"}>
              <PanellIntervencions
                segments={visibles}
                oradors={oradors}
                fonts={fonts}
                actiuId={segActiu?.id ?? null}
                rellotge={rellotge}
                filtres={filtres}
                buitAccio={buitAccio}
                onSalta={saltaSeg}
                infoPunt={infoPunt}
                font={ple.transcripcio}
                onMenu={onMenuSeg}
              />
              {menuAltaveu.menu}
            </div>
          )}

          {/* «Torna al moment actual»: enganxat a la part de baix de la pantalla mentre es llegeix la transcripció */}
          {tornaVisible && (
            <div className="sticky bottom-[80px] lg:bottom-16 z-10 h-0 flex justify-center pointer-events-none">
              <button
                type="button"
                onClick={() => {
                  setSegueix(true);
                  if (segActiu) desplaca(`visor-seg-${segActiu.id}`);
                }}
                className="pointer-events-auto -translate-y-[calc(100%+12px)] inline-flex items-center gap-6 h-[34px] px-14 rounded-pill bg-text-primary text-white text-[12px] font-semibold shadow-card-hover hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2"
              >
                <Play size={11} className="fill-white" aria-hidden /> Torna al moment actual
              </button>
            </div>
          )}
        </section>
      </div>

      <p className="sr-only" aria-live="polite">
        {avis}
      </p>
      {avis && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[84px] lg:bottom-24 z-[60] px-14 h-[36px] inline-flex items-center gap-6 rounded-pill bg-text-primary text-white text-[12.5px] font-medium shadow-card-hover" aria-hidden>
          <Check size={13} aria-hidden /> {avis}
        </div>
      )}
      {canviOrador && correccioOradors && (
        <CanviOrador
          apiBase={correccioOradors.apiBase}
          sessioId={correccioOradors.sessioId}
          segment={canviOrador}
          orador={oradors.get(canviOrador.oradorClau)}
          onClose={() => setCanviOrador(null)}
        />
      )}
    </div>
  );
}

/** Substitut del reproductor quan no hi ha vídeo o el navegador no el pot reproduir. */
function ModeLectura({ teFont, canal, temps, amagat }: { teFont: boolean; canal: string | null; temps: number; amagat: boolean }) {
  if (amagat) return null;
  return (
    <div className="relative bg-slate-900 text-white px-16 py-18 flex flex-col gap-12">
      <span className="w-[40px] h-[40px] rounded-full bg-white/10 inline-flex items-center justify-center shrink-0" aria-hidden>
        <VideoOff size={18} className="text-white/80" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-semibold">{teFont ? "Aquest navegador no pot reproduir el vídeo aquí" : "Aquesta sessió no té vídeo enllaçat"}</p>
        <p className="text-[12.5px] text-white/75 mt-2 leading-relaxed">
          {teFont
            ? "Pots recórrer la transcripció i la línia de temps; per veure-ho, obre el vídeo al Canal Parlament"
            : "Pots llegir la transcripció i recórrer les intervencions; el vídeo s'enllaçarà quan el Canal el publiqui"}
          {temps > 0 && (
            <>
              {" "}
              (minut <span className="tabular-nums font-semibold text-white">{formatT(temps)}</span>)
            </>
          )}
          .
        </p>
      </div>
      {canal && (
        <a
          href={canal}
          target="_blank"
          rel="noreferrer"
          className="self-start inline-flex items-center gap-6 h-[34px] px-12 rounded-small bg-white text-text-primary text-[12.5px] font-semibold hover:bg-slate-100 whitespace-nowrap"
        >
          Veure al Canal Parlament <ExternalLink size={12} aria-hidden />
        </a>
      )}
    </div>
  );
}

function Dreceres() {
  const files: Array<[string[], string]> = [
    [["Espai", "K"], "Reprodueix o pausa"],
    [["←", "J"], "Enrere 10 segons"],
    [["→", "L"], "Endavant 10 segons"],
    [["/"], "Cerca a la transcripció"],
    [["Retorn"], "Coincidència següent"],
  ];
  return (
    <div className="p-6">
      <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-8">Dreceres de teclat</p>
      <dl className="space-y-6">
        {files.map(([tecles, desc]) => (
          <div key={desc} className="flex items-center justify-between gap-8">
            <dt className="flex items-center gap-4">
              {tecles.map((t) => (
                <kbd key={t} className="min-w-[22px] h-[22px] px-5 inline-flex items-center justify-center rounded-[5px] border border-border border-b-2 bg-background text-[11px] font-semibold text-text-primary">
                  {t}
                </kbd>
              ))}
            </dt>
            <dd className="text-[12px] text-text-secondary">{desc}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Esquelet del visor mentre es carreguen les dades (mateixa disposició: contingut a l'esquerra, vídeo a la dreta). */
export function PleVisorSkeleton() {
  const pols = "animate-pulse motion-reduce:animate-none";
  return (
    <div className="flex flex-col gap-12 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-x-20 lg:items-start" aria-busy="true" aria-label="Carregant el visor de la sessió">
      <div className="space-y-12 lg:col-start-2 lg:row-start-1">
        <div className="-mx-16 sm:mx-0 bg-surface sm:rounded-card border-y sm:border border-border shadow-card-md overflow-hidden">
          <div className={`aspect-video bg-slate-200 ${pols}`} />
          <div className="flex items-center gap-8 px-12 py-10">
            <div className={`w-[28px] h-[28px] rounded-full bg-slate-200 ${pols}`} />
            <div className={`h-[10px] flex-1 rounded bg-slate-100 ${pols}`} />
            <div className={`h-[10px] w-[48px] rounded bg-slate-100 ${pols}`} />
          </div>
        </div>
        <div className="rounded-card bg-surface border border-border shadow-card p-14 space-y-10">
          <div className={`h-[10px] w-[110px] rounded bg-slate-200 ${pols}`} />
          <div className={`h-[40px] rounded-small bg-slate-100 ${pols}`} />
        </div>
      </div>
      <div className="space-y-12 min-w-0 lg:col-start-1 lg:row-start-1">
        <div className={`h-[38px] w-full sm:w-[340px] rounded-small bg-slate-100 border border-border ${pols}`} />
        <div className="rounded-card bg-surface border border-border shadow-card">
          <div className="px-16 py-12 border-b border-border">
            <div className={`h-[10px] w-[160px] rounded bg-slate-200 ${pols}`} />
          </div>
          <div className="divide-y divide-border/70">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex gap-12 px-16 py-12">
                <div className={`w-[36px] h-[36px] rounded-full bg-slate-200 shrink-0 ${pols}`} />
                <div className="flex-1 space-y-6">
                  <div className={`h-[10px] w-[40%] rounded bg-slate-200 ${pols}`} />
                  <div className={`h-[10px] w-[90%] rounded bg-slate-100 ${pols}`} />
                  <div className={`h-[10px] w-[75%] rounded bg-slate-100 ${pols}`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
