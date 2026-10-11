"use client";

/**
 * Modal ràpid «Genera clip per a xarxes» (docs/altaveu/disseny.md §15,
 * docs/altaveu/analisi-editor.md §4.8 i §5.9).
 *
 * Previsualització amb una instància pròpia del reproductor de YouTube (sense
 * descarregar res), guia de retall del format, línia de temps del tros amb
 * mànecs imantats, subtítols i ganxo previsualitzats en HTML. «Exporta» crea el
 * clip amb `exportar: [format]` i segueix el progrés (useClip) fins a la
 * descàrrega; «Obre a l'editor» el crea sense exportar i hi navega.
 *
 * Escriptori: modal de 960 px. Mòbil (< 768 px): pantalla completa amb el
 * vídeo enganxat a dalt i el botó «Resultat».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, Check, ChevronDown, Clapperboard, Crosshair, Download, Eye, EyeOff, Monitor, Pause, Play, Repeat, Smartphone, SquarePen, X,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, BodyPortal, IconButton, MenuItem, Popover, ToolButton, controlCls, fieldCls } from "@/components/municipi/tauler/ui";
import { AltaveuApiError, useAltaveuMutacions, useClip } from "@/components/municipi/altaveu/useAltaveu";
import {
  FORMATS,
  PLANTILLA_SUBTITOLS_LIST,
  PLANTILLES_SUBTITOLS,
  cxDesDeRecorregut,
  generarLinies,
  paraulesDelRang,
  type CrearClipInput,
  type FormatClip,
  type PlantillaSubtitolsId,
} from "@/lib/altaveu";
import { CapesPreview } from "./CapesPreview";
import { ClipRangePicker } from "./ClipRangePicker";
import { EscenariRetall, type EstatVideo } from "./EscenariRetall";
import { ExportProgres } from "./ExportProgres";
import {
  contextDelTall,
  desaFormat,
  durClip,
  estatExport,
  finestraVisible,
  hms,
  limita,
  llegeixFormat,
  normalitzaTall,
  objectiusImantacio,
  plantillaPerDefecte,
  tallDeSeleccio,
  tallPerDefecte,
  type EstatExportRapid,
  type OrigenRapid,
  type PleClipContext,
  type Tall,
} from "./utils";
import type { YoutubePlayerHandle } from "@/components/municipi/plens/YoutubePlayer";

const SW = 1920;
const SH = 1080;
const DURADA_CURTA = 3;
const DURADA_LLARGA = 90;

function missatgeError(e: unknown): string {
  if (e instanceof AltaveuApiError) {
    if (e.status === 403) return "No tens permís per crear clips d'Altaveu.";
    if (e.status === 409 && !e.message) return "Aquest ple encara no es pot fer servir per a clips: comprova que estigui transcrit.";
    return e.message || `Error ${e.status}`;
  }
  return e instanceof Error ? e.message : "No s'ha pogut crear el clip.";
}

/** Descàrrega amb <a download> (funciona amb URLs del mateix origen). */
function descarregaUrl(url: string, nom: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function teCompartirFitxers(): boolean {
  try {
    return typeof navigator !== "undefined" && typeof navigator.canShare === "function" && !!window.matchMedia?.("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}

export function ClipRapidModal({ ctx, origen, avatar, onClose }: { ctx: PleClipContext; origen: OrigenRapid; avatar?: React.ReactNode; onClose: () => void }) {
  const { basePath } = useMunicipi();
  const router = useRouter();
  const { toast, error: toastError } = useToast();
  const { crear, accio, exportar } = useAltaveuMutacions();
  const reduce = useReducedMotion();
  const torn = origen.torn;
  const durada = ctx.durada;

  // ── Estat de l'edició ──
  const inicial = useMemo(() => {
    if (origen.seleccio) return { ...tallDeSeleccio(origen.seleccio.inici, origen.seleccio.fi, durada), llarga: false };
    return tallPerDefecte(torn.start, torn.end, durada);
  }, [origen.seleccio, torn.start, torn.end, durada]);
  const [tall, setTall] = useState<Tall>({ inici: inicial.inici, fi: inicial.fi });
  const [format, setFormatState] = useState<FormatClip>(() => llegeixFormat());
  const [recorregut, setRecorregut] = useState(0.5);
  const [subtitols, setSubtitols] = useState(true);
  const [plantilla, setPlantilla] = useState<PlantillaSubtitolsId>(() => plantillaPerDefecte(llegeixFormat()));
  const plantillaTocada = useRef(false);
  const [ganxo, setGanxo] = useState("");
  const [resultat, setResultat] = useState(false);
  const [finestra, setFinestra] = useState<Tall>(() => finestraVisible(ctx.torns, torn, { inici: inicial.inici, fi: inicial.fi }, durada));

  // ── Reproductor ──
  const playerRef = useRef<YoutubePlayerHandle>(null);
  const [temps, setTemps] = useState(inicial.inici);
  const [reproduint, setReproduint] = useState(false);
  const [bucle, setBucle] = useState(false);
  const [estatVideo, setEstatVideo] = useState<EstatVideo>("carregant");
  // iOS no deixa reproduir l'iframe per API fins que l'usuari hi toca una vegada
  const [demanaToc, setDemanaToc] = useState(false);
  const esperaPlay = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!reproduint) return;
    setDemanaToc(false);
    if (esperaPlay.current) clearTimeout(esperaPlay.current);
  }, [reproduint]);
  useEffect(() => () => {
    if (esperaPlay.current) clearTimeout(esperaPlay.current);
  }, []);

  // ── Exportació ──
  const [fase, setFase] = useState<"edicio" | "exportant">("edicio");
  const [clipId, setClipId] = useState<string | null>(null);
  const [iniciatAt, setIniciatAt] = useState(0);
  const [ara, setAra] = useState(() => Date.now());
  const [errorApi, setErrorApi] = useState<string | null>(null);
  const [obrintEditor, setObrintEditor] = useState(false);
  const [compartint, setCompartint] = useState(false);
  const descarregat = useRef(false);
  const fitxerShare = useRef<File | null>(null);
  const clipQ = useClip(clipId);
  const est: EstatExportRapid | null = clipQ.data
    ? estatExport(clipQ.data, format)
    : clipQ.isError
      ? { pas: 0, pct: 0, fase: "No s'ha pogut consultar l'estat del clip", estat: "error", error: missatgeError(clipQ.error), exportacio: null, indeterminat: false }
      : null;

  const setFormat = useCallback((f: FormatClip) => {
    setFormatState(f);
    desaFormat(f);
    if (!plantillaTocada.current) setPlantilla(plantillaPerDefecte(f));
    if (f === "16:9") setResultat(false);
  }, []);

  // La finestra visible s'amplia si el tall en surt (botons ±5 s, I/O)
  useEffect(() => {
    setFinestra((f) => {
      if (tall.inici >= f.inici && tall.fi <= f.fi) return f;
      return { inici: Math.max(0, Math.min(f.inici, tall.inici - 5)), fi: Math.min(durada || tall.fi + 5, Math.max(f.fi, tall.fi + 5)) };
    });
  }, [tall, durada]);

  const objectius = useMemo(() => objectiusImantacio(ctx.segments, ctx.torns, finestra), [ctx.segments, ctx.torns, finestra]);
  const paraulesFinestra = useMemo(() => paraulesDelRang(ctx.segments, finestra.inici - 5, finestra.fi + 5).paraules, [ctx.segments, finestra]);
  const segmentsFinestra = useMemo(() => ctx.segments.filter((s) => s.end >= finestra.inici - 5 && s.start <= finestra.fi + 5), [ctx.segments, finestra]);
  const ctxEntrada = useMemo(() => contextDelTall(paraulesFinestra, segmentsFinestra, tall.inici), [paraulesFinestra, segmentsFinestra, tall.inici]);
  const ctxSortida = useMemo(() => contextDelTall(paraulesFinestra, segmentsFinestra, tall.fi), [paraulesFinestra, segmentsFinestra, tall.fi]);
  const tornsFinestra = useMemo(() => ctx.torns.filter((t) => t.end > finestra.inici && t.start < finestra.fi), [ctx.torns, finestra]);

  // Línies de subtítols per a la previsualització (mateix algorisme que el servidor)
  const linies = useMemo(() => {
    const p = PLANTILLES_SUBTITOLS[plantilla];
    const { paraules } = paraulesDelRang(ctx.segments, tall.inici, tall.fi);
    return generarLinies(paraules, [tall], {
      maxCaractersLinia: FORMATS[format].caracters,
      maxLinies: p.maxLinies,
      paraulesPerGrup: plantilla === "paraula" ? p.paraulesPerGrup ?? 2 : undefined,
    });
  }, [ctx.segments, tall, format, plantilla]);

  // ── Transport ──
  const tallRef = useRef(tall);
  tallRef.current = tall;
  const bucleRef = useRef(bucle);
  bucleRef.current = bucle;

  // Capçal fluid mentre reprodueix; atura (o torna a l'entrada) en arribar a la sortida
  useEffect(() => {
    if (!reproduint) return;
    let raf = 0;
    let ultim = 0;
    const pas = (ara: number) => {
      const p = playerRef.current;
      if (p) {
        const t = p.getTime();
        const tl = tallRef.current;
        if (t >= tl.fi) {
          if (bucleRef.current) p.seek(tl.inici, { play: true });
          else {
            p.pause();
            p.seek(tl.fi, { play: false });
          }
        } else if (ara - ultim > 80) {
          ultim = ara;
          setTemps(t);
        }
      }
      raf = requestAnimationFrame(pas);
    };
    raf = requestAnimationFrame(pas);
    return () => cancelAnimationFrame(raf);
  }, [reproduint]);

  const onTimePlayer = useCallback((t: number) => {
    setTemps(t);
  }, []);

  const salta = useCallback((t: number) => {
    playerRef.current?.seek(limita(t, 0, durada || t), { play: false });
    setTemps(t);
  }, [durada]);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    if (!p) return;
    if (reproduint) {
      p.pause();
      return;
    }
    const t = p.getTime();
    const tl = tallRef.current;
    if (t < tl.inici - 0.2 || t >= tl.fi - 0.2) p.seek(tl.inici, { play: true });
    else p.play();
    if (esperaPlay.current) clearTimeout(esperaPlay.current);
    esperaPlay.current = setTimeout(() => {
      if (window.matchMedia?.("(pointer: coarse)").matches) setDemanaToc(true);
    }, 1800);
  }, [reproduint]);

  const commutaBucle = () => {
    const nou = !bucle;
    setBucle(nou);
    if (nou) playerRef.current?.seek(tall.inici, { play: true });
  };

  const canviaTall = useCallback(
    (t: Tall, fix: "inici" | "fi" = "fi") => setTall(normalitzaTall(t, durada || Math.max(t.fi, 1), fix)),
    [durada],
  );

  // ── Exportació ──
  const exportant = fase === "exportant";
  const d = tall.fi - tall.inici;
  const massaCurt = d < DURADA_CURTA;
  const cx = format === "16:9" ? 0.5 : cxDesDeRecorregut(SW, SH, format, 1, recorregut);

  const input = (ambExport: boolean): CrearClipInput => ({
    pleId: ctx.pleId,
    origen: { tipus: "TORN", inici: torn.start, fi: torn.end, ref: String(torn.idx) },
    inici: tall.inici,
    fi: tall.fi,
    regidorId: torn.regidorId,
    plantilla,
    format,
    enquadre: { mode: "retall", cx: Math.round(cx * 1000) / 1000, cy: 0.5, zoom: 1 },
    subtitols,
    ganxo: ganxo.trim() || undefined,
    exportar: ambExport ? [format] : undefined,
  });

  async function exporta(forca = false) {
    if ((!forca && exportant) || massaCurt || crear.isPending) return;
    setErrorApi(null);
    playerRef.current?.pause();
    setFase("exportant");
    setIniciatAt(Date.now());
    setAra(Date.now());
    descarregat.current = false;
    try {
      const { clip } = await crear.mutateAsync(input(true));
      setClipId(clip.id);
    } catch (e) {
      setFase("edicio");
      const m = missatgeError(e);
      setErrorApi(m);
      toastError(m);
    }
  }

  async function obreEditor() {
    if (clipId) {
      router.push(`${basePath}/altaveu/${clipId}`);
      onClose();
      return;
    }
    if (obrintEditor) return;
    setErrorApi(null);
    setObrintEditor(true);
    try {
      const { clip } = await crear.mutateAsync(input(false));
      router.push(`${basePath}/altaveu/${clip.id}`);
      onClose();
    } catch (e) {
      const m = missatgeError(e);
      setErrorApi(m);
      toastError(m);
    } finally {
      setObrintEditor(false);
    }
  }

  function reintenta() {
    const c = clipQ.data;
    if (!clipId || !c) {
      void exporta(true);
      return;
    }
    descarregat.current = false;
    setIniciatAt(Date.now());
    if (c.estat === "ERROR" || c.estat === "CANCELLAT") accio.mutate({ id: clipId, accio: "reintentar" }, { onError: (e) => toastError(missatgeError(e)) });
    else exportar.mutate({ id: clipId, formats: [format], revisio: c.revisio }, { onError: (e) => toastError(missatgeError(e)) });
  }

  // Rellotge per a «Iniciat fa…»
  useEffect(() => {
    if (!exportant || est?.estat === "llest") return;
    const id = window.setInterval(() => setAra(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [exportant, est?.estat]);

  // Descàrrega automàtica (una sola vegada) i preparació del fitxer per compartir
  const expUrl = est?.estat === "llest" ? est.exportacio?.descarregaUrl ?? null : null;
  const expNom = est?.exportacio?.nomFitxer ?? "clip.mp4";
  useEffect(() => {
    if (!expUrl || descarregat.current) return;
    descarregat.current = true;
    descarregaUrl(expUrl, expNom);
    if (teCompartirFitxers()) {
      fetch(expUrl)
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then((b) => {
          const f = new File([b], expNom, { type: b.type || "video/mp4" });
          if (navigator.canShare?.({ files: [f] })) fitxerShare.current = f;
        })
        .catch(() => {
          /* compartir no disponible: queda «Descarrega» */
        });
    }
  }, [expUrl, expNom]);

  async function comparteix() {
    if (!expUrl) return;
    setCompartint(true);
    try {
      let f = fitxerShare.current;
      if (!f) {
        const r = await fetch(expUrl);
        const b = await r.blob();
        f = new File([b], expNom, { type: b.type || "video/mp4" });
      }
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: torn.nom });
      else descarregaUrl(expUrl, expNom);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) descarregaUrl(expUrl, expNom);
    } finally {
      setCompartint(false);
    }
  }

  // Tancar: si el clip encara s'està fent, avisa que continua a la cua
  const tanca = useCallback(() => {
    if (exportant && est?.estat !== "llest" && est?.estat !== "error") {
      toast("El clip continua a la cua d'Altaveu", "info", {
        action: { label: "Obre la cua", onClick: () => router.push(`${basePath}/altaveu`) },
        duration: 8000,
      });
    }
    onClose();
  }, [exportant, est?.estat, toast, router, basePath, onClose]);

  // ── Diàleg: bloqueig del scroll, focus inicial, trampa de focus i dreceres ──
  const panelRef = useRef<HTMLDivElement>(null);
  const progresRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const anterior = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
    return () => {
      document.body.style.overflow = prev;
      if (anterior && document.contains(anterior)) anterior.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (exportant) requestAnimationFrame(() => progresRef.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }));
  }, [exportant, reduce]);

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const el = e.target as HTMLElement;
    const escrivint = el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      tanca();
      return;
    }
    if (e.key === "Tab") {
      const focusables = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])') ?? [],
      ).filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void exporta();
      return;
    }
    if (escrivint || e.ctrlKey || e.metaKey || e.altKey || exportant) return;
    if (e.key === " " && el.tagName !== "BUTTON" && el.tagName !== "A") {
      e.preventDefault();
      togglePlay();
    } else if (e.key === "i" || e.key === "I") {
      e.preventDefault();
      canviaTall({ inici: playerRef.current?.getTime() ?? temps, fi: tall.fi }, "inici");
    } else if (e.key === "o" || e.key === "O") {
      e.preventDefault();
      canviaTall({ inici: tall.inici, fi: playerRef.current?.getTime() ?? temps }, "fi");
    }
  }

  // ── Presentació ──
  const posClip = limita(temps - tall.inici, 0, d);
  const retall = format !== "16:9";
  const subtitolCap = [torn.subtitol, ctx.titol].filter(Boolean).join(" · ");
  const llest = est?.estat === "llest";
  const cuaHref = `${basePath}/altaveu`;

  const estatDurada = massaCurt
    ? { text: "Massa curt", cls: "text-red-700", icon: AlertTriangle }
    : d > DURADA_LLARGA
      ? { text: "Llarg per a xarxes: prova de deixar-lo per sota de 90 s", cls: "text-amber-700", icon: AlertTriangle }
      : { text: "Bona durada per a xarxes", cls: "text-emerald-700", icon: Check };
  const IconaDurada = estatDurada.icon;

  const capes = useCallback(
    (w: number, h: number) => <CapesPreview format={format} w={w} h={h} t={temps} linies={linies} plantilla={plantilla} subtitols={subtitols} ganxo={ganxo} />,
    [format, temps, linies, plantilla, subtitols, ganxo],
  );

  const ajustBtn = "h-[28px] [@media(pointer:coarse)]:h-[40px] px-8 tabular-nums";

  return (
    <BodyPortal>
      <motion.div
        className="fixed inset-0 z-[200] flex items-stretch md:items-center justify-center md:p-16 bg-slate-900/40 md:backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduce ? 0 : 0.15 }}
        onMouseDown={(e) => e.target === e.currentTarget && !exportant && tanca()}
      >
        <motion.div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="clip-rapid-titol"
          aria-describedby="clip-rapid-sub"
          tabIndex={-1}
          onKeyDown={onKeyDown}
          initial={reduce ? { opacity: 1 } : { y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: reduce ? 0 : 0.22, ease: "easeOut" }}
          className="w-full h-[100dvh] md:h-auto md:max-w-[960px] md:max-h-[92vh] bg-surface md:rounded-[16px] shadow-2xl md:border border-border flex flex-col overflow-hidden outline-none"
        >
          {/* Capçalera */}
          <div className="flex items-start gap-8 px-12 md:px-20 pt-8 md:pt-16 pb-10 md:pb-12 border-b border-border">
            <IconButton label="Tanca" onClick={tanca} size={40} className="md:order-last -ml-4 md:ml-0 md:-mr-8 md:-mt-6">
              <X size={18} />
            </IconButton>
            <div className="flex-1 min-w-0 pt-2 md:pt-0">
              <h2 id="clip-rapid-titol" className="flex items-center gap-6 text-[16px] font-bold text-text-primary leading-snug">
                <Clapperboard size={16} className="text-brand shrink-0" aria-hidden /> Clip per a xarxes
              </h2>
              <p id="clip-rapid-sub" className="mt-4 flex items-center gap-6 min-w-0 text-[12px]">
                {avatar}
                <span className="font-semibold text-text-primary truncate">{torn.nom}</span>
                {subtitolCap && <span className="text-text-secondary truncate">· {subtitolCap}</span>}
              </p>
            </div>
          </div>

          {/* Cos */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <div className="md:grid md:grid-cols-[minmax(0,1fr)_260px] md:gap-20 md:px-20 md:py-16">
              {/* Columna esquerra (a mòbil, «contents»: el vídeo queda enganxat durant tot el desplaçament) */}
              <div className="contents md:block md:min-w-0">
                {/* Vídeo + transport (enganxats a dalt a mòbil) */}
                <div className="sticky top-0 z-30 bg-surface px-12 pt-10 pb-6 md:static md:p-0 shadow-[0_6px_8px_-8px_rgba(13,27,42,0.25)] md:shadow-none">
                  <EscenariRetall
                    ref={playerRef}
                    youtubeId={ctx.youtubeId}
                    titol={`Previsualització del ple: ${ctx.titol}`}
                    start={inicial.inici}
                    format={format}
                    recorregut={recorregut}
                    onRecorregut={setRecorregut}
                    resultat={resultat}
                    congelat={exportant}
                    reproduint={reproduint}
                    onTogglePlay={togglePlay}
                    onTime={onTimePlayer}
                    onPlayingChange={setReproduint}
                    estatVideo={estatVideo}
                    onEstatVideo={setEstatVideo}
                    capes={capes}
                    demanaToc={demanaToc && !reproduint}
                  />
                  <div className="flex items-center gap-8 mt-8">
                    <button
                      type="button"
                      onClick={togglePlay}
                      disabled={exportant}
                      aria-label={reproduint ? "Pausa" : "Reprodueix el tall"}
                      title={reproduint ? "Pausa (Espai)" : "Reprodueix el tall (Espai)"}
                      className="w-[36px] h-[36px] [@media(pointer:coarse)]:w-[44px] [@media(pointer:coarse)]:h-[44px] shrink-0 rounded-full bg-brand text-white flex items-center justify-center hover:bg-brand-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2"
                    >
                      {reproduint ? <Pause size={16} aria-hidden /> : <Play size={16} className="ml-[2px]" aria-hidden />}
                    </button>
                    <span className="text-[12px] tabular-nums text-text-secondary whitespace-nowrap">
                      <span className="font-semibold text-text-primary">{durClip(posClip)}</span> / {durClip(d)}
                      <span className="hidden sm:inline"> del clip</span>
                    </span>
                    <ToolButton active={bucle} onClick={commutaBucle} disabled={exportant} aria-pressed={bucle} title="Reprodueix el tall en bucle" className="[@media(pointer:coarse)]:h-[40px]">
                      <Repeat size={14} aria-hidden /> <span className="hidden sm:inline">Escolta el tall</span>
                      <span className="sm:hidden">Bucle</span>
                    </ToolButton>
                    {retall && (
                      <button
                        type="button"
                        onClick={() => setResultat((r) => !r)}
                        aria-pressed={resultat}
                        className={`md:hidden ml-auto inline-flex items-center gap-5 h-[32px] [@media(pointer:coarse)]:h-[40px] px-10 rounded-pill text-[12px] font-semibold ${
                          resultat ? "bg-slate-900 text-white" : "bg-slate-100 text-text-primary"
                        }`}
                      >
                        {resultat ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />} Resultat
                      </button>
                    )}
                  </div>
                </div>

                {/* Línia de temps */}
                <div className="px-12 md:px-0 mt-10 md:mt-14">
                  <ClipRangePicker
                    finestra={finestra}
                    tall={tall}
                    onTall={canviaTall}
                    intervencio={{ start: torn.start, end: torn.end }}
                    torns={tornsFinestra}
                    objectius={objectius}
                    temps={temps}
                    onSeek={salta}
                    durada={durada}
                    disabled={exportant}
                  />

                  <dl className="mt-4 space-y-4 text-[12px] text-text-secondary">
                    <FilaParaules etiqueta="Comença" c={ctxEntrada} punt="entrada" onAjusta={exportant ? undefined : (t) => canviaTall({ inici: t, fi: tall.fi }, "inici")} temps={tall.inici} />
                    <FilaParaules etiqueta="Acaba" c={ctxSortida} punt="sortida" onAjusta={exportant ? undefined : (t) => canviaTall({ inici: tall.inici, fi: t }, "fi")} temps={tall.fi} />
                  </dl>

                  <div className="mt-10 flex flex-wrap items-center gap-x-12 gap-y-6">
                    <div className="flex items-center gap-4" role="group" aria-label="Ajusta l'entrada">
                      <span className="text-[11px] font-semibold text-text-tertiary mr-2">Entrada</span>
                      <ToolButton className={ajustBtn} disabled={exportant} onClick={() => canviaTall({ inici: tall.inici - 5, fi: tall.fi }, "inici")} aria-label="Avança l'entrada 5 segons abans">
                        −5 s
                      </ToolButton>
                      <ToolButton className={ajustBtn} disabled={exportant} onClick={() => canviaTall({ inici: tall.inici + 5, fi: tall.fi }, "inici")} aria-label="Retarda l'entrada 5 segons">
                        +5 s
                      </ToolButton>
                    </div>
                    <div className="flex items-center gap-4" role="group" aria-label="Ajusta la sortida">
                      <span className="text-[11px] font-semibold text-text-tertiary mr-2">Sortida</span>
                      <ToolButton className={ajustBtn} disabled={exportant} onClick={() => canviaTall({ inici: tall.inici, fi: tall.fi - 5 }, "fi")} aria-label="Avança la sortida 5 segons">
                        −5 s
                      </ToolButton>
                      <ToolButton className={ajustBtn} disabled={exportant} onClick={() => canviaTall({ inici: tall.inici, fi: tall.fi + 5 }, "fi")} aria-label="Retarda la sortida 5 segons">
                        +5 s
                      </ToolButton>
                    </div>
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        disabled={exportant}
                        onClick={() => canviaTall({ inici: Math.max(0, torn.start - 0.5), fi: torn.end + 0.5 })}
                        className="h-[28px] [@media(pointer:coarse)]:h-[40px] px-6 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-background disabled:opacity-40"
                      >
                        Només la intervenció
                      </button>
                      <button
                        type="button"
                        disabled={exportant}
                        onClick={() => {
                          const t = tallPerDefecte(torn.start, torn.end, durada);
                          canviaTall({ inici: t.inici, fi: t.fi });
                        }}
                        className="h-[28px] [@media(pointer:coarse)]:h-[40px] px-6 rounded-small text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-background disabled:opacity-40"
                      >
                        Restableix (±10 s)
                      </button>
                    </div>
                  </div>

                  {inicial.llarga && (
                    <p className="mt-10 flex items-start gap-6 rounded-small border border-amber-200 bg-amber-50 px-10 py-8 text-[12px] text-amber-800">
                      <AlertTriangle size={13} className="shrink-0 mt-[1px]" aria-hidden />
                      La intervenció dura {durClip(torn.end - torn.start)}: hem proposat el primer minut. Ajusta el tall o obre l&apos;editor.
                    </p>
                  )}
                </div>
              </div>

              {/* Columna dreta: opcions o progrés */}
              <div className="px-12 md:px-0 mt-16 md:mt-0 pb-16 md:pb-0 space-y-16">
                {errorApi && (
                  <div role="alert" className="flex items-start gap-8 rounded-card border border-red-200 bg-red-50 px-12 py-10 text-[12px] text-red-800">
                    <AlertTriangle size={14} className="shrink-0 mt-[1px]" aria-hidden />
                    <span className="flex-1 min-w-0 break-words">{errorApi}</span>
                    <IconButton label="Amaga l'error" size={24} onClick={() => setErrorApi(null)} className="-mr-4 -mt-2 text-red-700">
                      <X size={13} />
                    </IconButton>
                  </div>
                )}

                {exportant && (
                  <div ref={progresRef} className="scroll-mt-[320px]">
                    <ExportProgres
                      estat={est}
                      ara={ara}
                      iniciatAt={iniciatAt}
                      creant={crear.isPending || (!!clipId && !clipQ.data)}
                      cuaHref={cuaHref}
                      potCompartir={llest && teCompartirFitxers()}
                      compartint={compartint}
                      onDescarrega={() => expUrl && descarregaUrl(expUrl, expNom)}
                      onComparteix={comparteix}
                      onReintenta={reintenta}
                      reintentant={accio.isPending || exportar.isPending}
                      onObreEditor={obreEditor}
                    />
                  </div>
                )}

                <fieldset disabled={exportant} className={`space-y-16 min-w-0 ${exportant ? "opacity-60" : ""}`}>
                  {/* Format */}
                  <section aria-labelledby="clip-rapid-format">
                    <h3 id="clip-rapid-format" className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">
                      Format
                    </h3>
                    <div role="radiogroup" aria-labelledby="clip-rapid-format" className="grid grid-cols-2 md:grid-cols-1 gap-4 p-[3px] rounded-small bg-slate-100 border border-border">
                      {(["9:16", "16:9"] as const).map((f) => {
                        const on = format === f;
                        const Icona = f === "9:16" ? Smartphone : Monitor;
                        return (
                          <button
                            key={f}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            onClick={() => setFormat(f)}
                            className={`flex items-center gap-8 min-h-[44px] md:min-h-[48px] px-10 rounded-[6px] text-left transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                              on ? "bg-surface shadow-card text-text-primary" : "text-text-secondary hover:text-text-primary"
                            }`}
                          >
                            <Icona size={16} className={on ? "text-brand shrink-0" : "shrink-0"} aria-hidden />
                            <span className="min-w-0">
                              <span className="block text-[13px] font-semibold leading-tight">{FORMATS[f].label}</span>
                              <span className="hidden md:block text-[11px] text-text-tertiary leading-tight truncate">{FORMATS[f].us}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-6 flex items-center gap-8">
                      <Popover
                        width={240}
                        trigger={(open, toggle) => (
                          <button
                            type="button"
                            onClick={toggle}
                            aria-expanded={open}
                            aria-haspopup="menu"
                            className={`inline-flex items-center gap-4 h-[32px] [@media(pointer:coarse)]:h-[40px] px-8 -ml-8 rounded-small text-[12px] font-medium hover:bg-background ${
                              format === "1:1" || format === "4:5" ? "text-brand font-semibold" : "text-text-secondary hover:text-text-primary"
                            }`}
                          >
                            {format === "1:1" || format === "4:5" ? FORMATS[format].label : "Més formats"} <ChevronDown size={12} aria-hidden />
                          </button>
                        )}
                      >
                        {(close) => (
                          <div role="menu" aria-label="Més formats">
                            {(["1:1", "4:5"] as const).map((f) => (
                              <MenuItem
                                key={f}
                                role="menuitemradio"
                                aria-checked={format === f}
                                selected={format === f}
                                onClick={() => {
                                  setFormat(f);
                                  close();
                                }}
                              >
                                <span className="min-w-0">
                                  <span className="block font-semibold">{FORMATS[f].label}</span>
                                  <span className="block text-[11px] text-text-tertiary">{FORMATS[f].us}</span>
                                </span>
                              </MenuItem>
                            ))}
                          </div>
                        )}
                      </Popover>
                    </div>
                    {retall && (
                      <div className="mt-6 flex items-start gap-8">
                        <p className="flex-1 text-[12px] text-text-secondary leading-snug">Arrossega el requadre per enquadrar qui parla.</p>
                        <ToolButton onClick={() => setRecorregut(0.5)} disabled={recorregut === 0.5} className="[@media(pointer:coarse)]:h-[40px]">
                          <Crosshair size={13} aria-hidden /> Centra
                        </ToolButton>
                      </div>
                    )}
                  </section>

                  {/* Subtítols */}
                  <section aria-labelledby="clip-rapid-subs" className="pt-14 border-t border-border">
                    <div className="flex items-center gap-8 min-h-[32px]">
                      <h3 id="clip-rapid-subs" className="flex-1 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                        Subtítols
                      </h3>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={subtitols}
                        aria-labelledby="clip-rapid-subs"
                        onClick={() => setSubtitols((s) => !s)}
                        className={`relative w-[36px] h-[20px] [@media(pointer:coarse)]:w-[44px] [@media(pointer:coarse)]:h-[26px] rounded-full transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-2 ${
                          subtitols ? "bg-brand" : "bg-slate-300"
                        }`}
                      >
                        <span
                          className={`absolute top-[2px] left-[2px] w-[16px] h-[16px] [@media(pointer:coarse)]:w-[22px] [@media(pointer:coarse)]:h-[22px] rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${
                            subtitols ? "translate-x-[16px] [@media(pointer:coarse)]:translate-x-[18px]" : ""
                          }`}
                        />
                      </button>
                    </div>
                    {subtitols ? (
                      <label className="block mt-6">
                        <span className="block text-[12px] text-text-secondary mb-4">Estil</span>
                        <select
                          value={plantilla}
                          onChange={(e) => {
                            plantillaTocada.current = true;
                            setPlantilla(e.target.value as PlantillaSubtitolsId);
                          }}
                          className={`${controlCls} [@media(pointer:coarse)]:h-[44px]`}
                        >
                          {PLANTILLA_SUBTITOLS_LIST.map((id) => (
                            <option key={id} value={id}>
                              {PLANTILLES_SUBTITOLS[id].label}
                            </option>
                          ))}
                        </select>
                        <span className="block mt-4 text-[11px] text-text-tertiary leading-snug">{PLANTILLES_SUBTITOLS[plantilla].descripcio}</span>
                      </label>
                    ) : (
                      <p className="mt-4 text-[11px] text-amber-700 leading-snug">Recomanem subtítols: molta gent mira els vídeos sense so.</p>
                    )}
                  </section>

                  {/* Ganxo */}
                  <section className="pt-14 border-t border-border">
                    <label className="block">
                      <span className="block text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">
                        Títol a dalt <span className="normal-case tracking-normal font-medium">(opcional)</span>
                      </span>
                      <input
                        value={ganxo}
                        onChange={(e) => setGanxo(e.target.value)}
                        maxLength={120}
                        placeholder="Ex.: «Això no és cert»"
                        className={`${fieldCls} h-[38px] [@media(pointer:coarse)]:h-[44px]`}
                      />
                      <span className="block mt-4 text-[11px] text-text-tertiary">El ganxo que es veu durant tot el clip.</span>
                    </label>
                  </section>

                  {/* Durada */}
                  <section className="pt-14 border-t border-border" aria-live="polite">
                    <h3 className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Durada</h3>
                    <p className="mt-2 text-[20px] font-semibold tabular-nums text-text-primary">{durClip(d)}</p>
                    <p className={`mt-2 flex items-start gap-4 text-[12px] leading-snug ${estatDurada.cls}`}>
                      <IconaDurada size={13} className="shrink-0 mt-[1px]" aria-hidden /> {estatDurada.text}
                    </p>
                    <p className="mt-4 text-[11px] text-text-tertiary tabular-nums">
                      {hms(tall.inici)} – {hms(tall.fi)} del ple
                    </p>
                  </section>
                </fieldset>
              </div>
            </div>
          </div>

          {/* Peu */}
          <div className="flex items-center gap-8 px-12 md:px-20 pt-10 md:pt-12 pb-[max(10px,env(safe-area-inset-bottom))] md:pb-12 border-t border-border bg-surface md:bg-background/60">
            {exportant ? (
              <>
                {!llest && <p className="hidden md:block flex-1 text-[12px] text-text-tertiary">Pots tancar: el clip continuarà a la cua d&apos;Altaveu.</p>}
                <ActionButton variant="secondary" onClick={tanca} className={`${llest ? "flex-1 md:flex-none md:ml-auto" : "flex-1 md:flex-none"} h-[48px] md:h-[34px] text-[15px] md:text-[13px]`}>
                  Tanca
                </ActionButton>
              </>
            ) : (
              <>
                <p className="hidden md:block flex-1 text-[11px] text-text-tertiary">
                  <kbd className="font-sans font-semibold">Espai</kbd> reprodueix · <kbd className="font-sans font-semibold">I</kbd>/<kbd className="font-sans font-semibold">O</kbd> entrada i sortida
                </p>
                <ActionButton
                  variant="secondary"
                  onClick={obreEditor}
                  loading={obrintEditor}
                  disabled={crear.isPending && !obrintEditor}
                  className="flex-1 md:flex-none h-[48px] md:h-[34px] text-[15px] md:text-[13px]"
                >
                  {!obrintEditor && <SquarePen size={14} aria-hidden />} Obre a l&apos;editor
                </ActionButton>
                <ActionButton
                  onClick={() => void exporta()}
                  disabled={massaCurt || obrintEditor}
                  title={massaCurt ? "El clip ha de durar almenys 3 s" : "Exporta (Ctrl+Intro)"}
                  className="flex-1 md:flex-none h-[48px] md:h-[34px] text-[15px] md:text-[13px]"
                >
                  <Download size={14} aria-hidden /> Exporta
                </ActionButton>
              </>
            )}
          </div>
        </motion.div>
      </motion.div>
    </BodyPortal>
  );
}

function FilaParaules({
  etiqueta,
  c,
  punt,
  temps,
  onAjusta,
}: {
  etiqueta: string;
  c: ReturnType<typeof contextDelTall>;
  punt: "entrada" | "sortida";
  temps: number;
  onAjusta?: (t: number) => void;
}) {
  // A l'entrada, el que queda dins és el «després»; a la sortida, l'«abans»
  const fora = punt === "entrada" ? c.abans : c.despres;
  const dins = punt === "entrada" ? c.despres : c.abans;
  return (
    <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
      <dt className="font-semibold text-text-secondary">{etiqueta}:</dt>
      <dd className="min-w-0 flex-1 leading-relaxed">
        {!fora && !dins ? (
          <span className="text-text-tertiary">Sense paraules a {hms(temps)}</span>
        ) : punt === "entrada" ? (
          <span>
            «…{fora && <span className="text-text-tertiary">{fora} </span>}
            <span className="text-text-primary font-medium">{dins}</span>…»
          </span>
        ) : (
          <span>
            «…<span className="text-text-primary font-medium">{dins}</span>
            {fora && <span className="text-text-tertiary"> {fora}</span>}…»
          </span>
        )}
        {c.enmig && (
          <span className="ml-6 inline-flex items-center gap-4 text-amber-700">
            <AlertTriangle size={12} aria-hidden /> Talla enmig d&apos;una frase
            {onAjusta && c.ajust != null && (
              <button type="button" onClick={() => onAjusta(c.ajust!)} className="ml-2 min-h-[24px] font-semibold underline underline-offset-2 hover:text-amber-900">
                Ajusta
              </button>
            )}
          </span>
        )}
      </dd>
    </div>
  );
}
