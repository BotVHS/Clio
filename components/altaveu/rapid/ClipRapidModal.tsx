"use client";

/**
 * Modal ràpid «Nou clip» (docs/altaveu/v2-pla.md §11.4; direcció visual:
 * docs/altaveu/revisio-ui.md §3.4). Previsualització amb una instància pròpia
 * del reproductor de YouTube (sense descarregar res), guia de retall del
 * format, rang amb mànecs imantats i subtítols i títol en HTML.
 *
 * «Exporta» crea un projecte V2 (POST /api/altaveu/projectes amb
 * `des.pleMunicipal`): el servidor crea (o reutilitza) el tros de ple i
 * exporta quan el recurs és a punt. Si cal tocar l'edició (enquadrament o
 * subtítols desactivats), es crea sense exportar, es desa l'edició i s'exporta.
 * El progrés va al peu. «Obre a l'editor» el crea i hi navega.
 *
 * Escriptori: modal de 920 px. Mòbil: pantalla completa.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChevronDown, Pause, Play, Repeat, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, BodyPortal, IconButton, MenuItem, Popover, controlCls, fieldCls } from "@/components/municipi/tauler/ui";
import type { YoutubePlayerHandle } from "@/components/municipi/plens/YoutubePlayer";
import {
  FORMATS,
  PLANTILLA_SUBTITOLS_LIST,
  PLANTILLES_SUBTITOLS,
  cxDesDeRecorregut,
  generarLinies,
  paraulesDelRang,
  type FormatClip,
  type PlantillaSubtitolsId,
} from "@/lib/altaveu/base";
import type { CrearExportacionsResponse, CrearProjecteInput, CrearProjecteResponse, DesarProjecteResponse, ExportacionsResponse, ProjecteDetall } from "@/lib/altaveu/api";
import { pistaPrincipal, type ClipVideo, type Edicio } from "@/lib/altaveu/edicio";
import { AltaveuApiError, altaveuFetch } from "@/components/altaveu/useAltaveu";
import { CapesPreview } from "./CapesPreview";
import { ClipRangePicker } from "./ClipRangePicker";
import { EscenariRetall, type EstatVideo } from "./EscenariRetall";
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
  presetPerFormat,
  rutaAltaveuDesDeMunicipi,
  rutaEditorDesDeMunicipi,
  tallDeSeleccio,
  tallPerDefecte,
  tc,
  type OrigenRapid,
  type PleClipContext,
  type Tall,
} from "./utils";

const SW = 1920;
const SH = 1080;
const DURADA_CURTA = 3;
const DURADA_LLARGA = 90;

function missatgeError(e: unknown): string {
  if (e instanceof AltaveuApiError) {
    if (e.status === 403) return "No tens permís per crear clips d'Altaveu.";
    if (e.status === 501) return "Altaveu encara no pot importar aquest ple.";
    return e.message || `Error ${e.status}`;
  }
  return e instanceof Error ? e.message : "No s'ha pogut crear el clip.";
}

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

/** Ajusta l'edició acabada de crear: enquadrament del clip principal i subtítols. */
function ajustaEdicio(e: Edicio, format: FormatClip, cx: number, subtitols: boolean): Edicio {
  const nova: Edicio = JSON.parse(JSON.stringify(e));
  const clip = pistaPrincipal(nova)?.clips.find((c): c is ClipVideo => c.tipus === "video");
  if (clip) clip.encaix = { ...(clip.encaix ?? {}), [format]: { mode: "retall", cx: Math.round(cx * 1000) / 1000, cy: 0.5, zoom: 1 } };
  if (!subtitols && nova.subtitols) nova.subtitols.activat = false;
  return nova;
}

export function ClipRapidModal({ ctx, origen, onClose }: { ctx: PleClipContext; origen: OrigenRapid; onClose: () => void }) {
  const { basePath, clioUser } = useMunicipi();
  const router = useRouter();
  const { toast, error: toastError } = useToast();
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

  // ── Projecte i exportació ──
  const [projecteId, setProjecteId] = useState<string | null>(null);
  const [exportant, setExportant] = useState(false);
  const [creant, setCreant] = useState(false);
  const [obrintEditor, setObrintEditor] = useState(false);
  const [errorApi, setErrorApi] = useState<string | null>(null);
  const [compartint, setCompartint] = useState(false);
  const descarregat = useRef(false);
  const fitxerShare = useRef<File | null>(null);

  const projecteQ = useQuery({
    queryKey: ["altaveu", "rapid", projecteId],
    queryFn: async () => {
      const [p, e] = await Promise.all([
        altaveuFetch<ProjecteDetall>(`/api/altaveu/projectes/${encodeURIComponent(projecteId!)}`),
        altaveuFetch<ExportacionsResponse>(`/api/altaveu/projectes/${encodeURIComponent(projecteId!)}/exportacions`).catch(() => ({ exportacions: [] })),
      ]);
      return { p, exportacions: e.exportacions };
    },
    enabled: !!projecteId && exportant,
    refetchInterval: (q) => {
      const d = q.state.data;
      if (!d) return 2500;
      return estatExport(d.p, format, d.exportacions).estat === "curs" ? 2500 : false;
    },
  });
  const est = projecteQ.data ? estatExport(projecteQ.data.p, format, projecteQ.data.exportacions) : null;
  const llest = est?.estat === "llest";

  const setFormat = useCallback((f: FormatClip) => {
    setFormatState(f);
    desaFormat(f);
    if (!plantillaTocada.current) setPlantilla(plantillaPerDefecte(f));
    if (f === "16:9") setResultat(false);
  }, []);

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

  const canviaTall = useCallback((t: Tall, fix: "inici" | "fi" = "fi") => setTall(normalitzaTall(t, durada || Math.max(t.fi, 1), fix)), [durada]);

  // ── Crear el projecte ──
  const d = tall.fi - tall.inici;
  const massaCurt = d < DURADA_CURTA;
  const cx = format === "16:9" ? 0.5 : cxDesDeRecorregut(SW, SH, format, 1, recorregut);
  const calAjust = Math.abs(cx - 0.5) > 0.001 || !subtitols;
  const sortida = { format, preset: presetPerFormat(format) };

  async function creaProjecte(ambExport: boolean): Promise<string> {
    const input: CrearProjecteInput = {
      espaiSlug: ctx.slug,
      formatPrincipal: format,
      des: {
        pleMunicipal: {
          slug: ctx.slug,
          pleId: ctx.pleId,
          inici: tall.inici,
          fi: tall.fi,
          origen: origen.seleccio ? { tipus: "SELECCIO", ref: String(torn.idx) } : { tipus: "TORN", ref: String(torn.idx) },
          regidorId: torn.regidorId,
        },
        ganxo: ganxo.trim() || undefined,
        plantillaSubtitols: plantilla,
      },
      ...(ambExport && !calAjust ? { exportar: [sortida] } : {}),
    };
    const { projecte } = await altaveuFetch<CrearProjecteResponse>("/api/altaveu/projectes", { method: "POST", body: JSON.stringify(input) });
    if (calAjust) {
      const edicio = ajustaEdicio(projecte.edicio, format, cx, subtitols);
      const r = await altaveuFetch<DesarProjecteResponse>(`/api/altaveu/projectes/${encodeURIComponent(projecte.id)}`, { method: "PATCH", body: JSON.stringify({ revisio: projecte.revisio, edicio }) });
      if (ambExport) {
        await altaveuFetch<CrearExportacionsResponse>(`/api/altaveu/projectes/${encodeURIComponent(projecte.id)}/exportacions`, { method: "POST", body: JSON.stringify({ revisio: r.revisio, sortides: [sortida] }) });
      }
    }
    return projecte.id;
  }

  async function exporta() {
    if (exportant || massaCurt || creant) return;
    setErrorApi(null);
    playerRef.current?.pause();
    setCreant(true);
    descarregat.current = false;
    try {
      const id = projecteId ?? (await creaProjecte(true));
      setProjecteId(id);
      setExportant(true);
    } catch (e) {
      const m = missatgeError(e);
      setErrorApi(m);
      toastError(m);
    } finally {
      setCreant(false);
    }
  }

  async function obreEditor() {
    if (obrintEditor) return;
    if (projecteId) {
      router.push(rutaEditorDesDeMunicipi(basePath, clioUser, projecteId));
      onClose();
      return;
    }
    setErrorApi(null);
    setObrintEditor(true);
    try {
      const id = await creaProjecte(false);
      router.push(rutaEditorDesDeMunicipi(basePath, clioUser, id));
      onClose();
    } catch (e) {
      const m = missatgeError(e);
      setErrorApi(m);
      toastError(m);
    } finally {
      setObrintEditor(false);
    }
  }

  async function reintenta() {
    if (!projecteId || !projecteQ.data) return;
    descarregat.current = false;
    setErrorApi(null);
    try {
      const { p } = projecteQ.data;
      const recursError = p.recursos.find((r) => r.estat === "ERROR" || r.estat === "CANCELLAT");
      if (recursError) {
        await altaveuFetch(`/api/altaveu/recursos/${encodeURIComponent(recursError.id)}/accions`, { method: "POST", body: JSON.stringify({ accio: "reintentar" }) });
      }
      await altaveuFetch(`/api/altaveu/projectes/${encodeURIComponent(projecteId)}/exportacions`, { method: "POST", body: JSON.stringify({ revisio: p.revisio, sortides: [sortida] }) });
      await projecteQ.refetch();
    } catch (e) {
      toastError(missatgeError(e));
    }
  }

  // Descàrrega automàtica (una sola vegada) i fitxer per compartir
  const expUrl = llest ? est?.exportacio?.descarregaUrl ?? null : null;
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
        .catch(() => null);
    }
  }, [expUrl, expNom]);

  async function comparteix() {
    if (!expUrl) return;
    setCompartint(true);
    try {
      let f = fitxerShare.current;
      if (!f) {
        const b = await (await fetch(expUrl)).blob();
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

  const tanca = useCallback(() => {
    if (exportant && est?.estat === "curs") {
      toast("Continuarà a la cua si tanques.", "info", {
        action: { label: "Obre Altaveu", onClick: () => router.push(rutaAltaveuDesDeMunicipi(basePath, clioUser, ctx.slug)) },
        duration: 8000,
      });
    }
    onClose();
  }, [exportant, est?.estat, toast, router, basePath, clioUser, ctx.slug, onClose]);

  // ── Diàleg: bloqueig del scroll, focus, trampa de focus i dreceres ──
  const panelRef = useRef<HTMLDivElement>(null);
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
    } else if (e.key === "l" || e.key === "L") {
      e.preventDefault();
      commutaBucle();
    }
  }

  // ── Presentació ──
  const posClip = limita(temps - tall.inici, 0, d);
  const retall = format !== "16:9";
  const congelat = exportant || creant;
  const sub = [torn.nom, torn.subtitol?.split(" · ")[0], ctx.titol, hms(torn.start)].filter(Boolean);

  const capes = useCallback(
    (w: number, h: number) => <CapesPreview format={format} w={w} h={h} t={temps} linies={linies} plantilla={plantilla} subtitols={subtitols} ganxo={ganxo} />,
    [format, temps, linies, plantilla, subtitols, ganxo],
  );

  const btnPetit = "h-[24px] w-[28px] [@media(pointer:coarse)]:h-[40px] [@media(pointer:coarse)]:w-[44px] rounded-[4px] font-mono text-[11px] text-text-secondary hover:text-text-primary hover:bg-background disabled:opacity-40";
  const btnText = "h-[24px] [@media(pointer:coarse)]:h-[40px] px-6 rounded-[4px] text-[12px] font-medium text-text-secondary hover:text-text-primary hover:bg-background disabled:opacity-40";

  return (
    <BodyPortal>
      <div className="fixed inset-0 z-[200] flex items-stretch md:items-center justify-center md:p-16 bg-slate-900/50" onMouseDown={(e) => e.target === e.currentTarget && !exportant && tanca()}>
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="clip-rapid-titol"
          aria-describedby="clip-rapid-sub"
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className="w-full h-[100dvh] md:h-auto md:max-w-[920px] md:max-h-[92vh] bg-surface md:rounded-card shadow-card-md md:border border-border flex flex-col overflow-hidden outline-none"
        >
          {/* Capçalera */}
          <div className="flex items-center gap-8 h-[48px] md:h-[52px] px-12 md:px-20 border-b border-border shrink-0">
            <IconButton label="Tanca" onClick={tanca} size={40} className="md:order-last -ml-8 md:ml-0 md:-mr-8">
              <X size={18} />
            </IconButton>
            <div className="flex-1 min-w-0">
              <h2 id="clip-rapid-titol" className="text-[15px] font-semibold text-text-primary leading-tight">
                Nou clip
              </h2>
              <p id="clip-rapid-sub" className="text-[12px] text-text-secondary truncate">
                <span className="md:hidden">{sub.slice(0, 2).join(" · ")}</span>
                <span className="hidden md:inline">{sub.join(" · ")}</span>
              </p>
            </div>
          </div>

          {/* Cos */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <div className="md:grid md:grid-cols-[minmax(0,1fr)_240px] md:gap-20 md:px-20 md:py-16">
              <div className="contents md:block md:min-w-0">
                <div className="sticky top-0 z-30 bg-surface px-12 pt-10 pb-6 md:static md:p-0">
                  <EscenariRetall
                    ref={playerRef}
                    youtubeId={ctx.youtubeId}
                    video={ctx.video}
                    titol={`Previsualització del ple: ${ctx.titol}`}
                    start={inicial.inici}
                    format={format}
                    recorregut={recorregut}
                    onRecorregut={setRecorregut}
                    resultat={resultat}
                    congelat={congelat}
                    reproduint={reproduint}
                    onTogglePlay={togglePlay}
                    onTime={setTemps}
                    onPlayingChange={setReproduint}
                    estatVideo={estatVideo}
                    onEstatVideo={setEstatVideo}
                    capes={capes}
                    demanaToc={demanaToc && !reproduint}
                  />
                  {/* Transport */}
                  <div className="flex items-center gap-6 h-[32px] mt-6">
                    <button
                      type="button"
                      onClick={togglePlay}
                      disabled={congelat}
                      aria-label={reproduint ? "Pausa" : "Reprodueix el tall"}
                      title={reproduint ? "Pausa (Espai)" : "Reprodueix (Espai)"}
                      className="w-[32px] h-[32px] [@media(pointer:coarse)]:w-[44px] [@media(pointer:coarse)]:h-[44px] shrink-0 rounded-small text-text-primary hover:bg-background flex items-center justify-center disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                    >
                      {reproduint ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
                    </button>
                    <span className="font-mono tabular-nums text-[12px] text-text-secondary whitespace-nowrap">
                      <span className="text-text-primary">{durClip(posClip)}</span> / {durClip(d)}
                    </span>
                    <button
                      type="button"
                      onClick={commutaBucle}
                      disabled={congelat}
                      aria-pressed={bucle}
                      aria-label="Bucle"
                      title="Bucle (L)"
                      className={`w-[28px] h-[28px] [@media(pointer:coarse)]:w-[40px] [@media(pointer:coarse)]:h-[40px] rounded-small flex items-center justify-center hover:bg-background disabled:opacity-40 ${bucle ? "text-brand" : "text-text-tertiary"}`}
                    >
                      <Repeat size={14} aria-hidden />
                    </button>
                    {retall && (
                      <div role="radiogroup" aria-label="Vista" className="ml-auto flex items-center text-[12px]">
                        {(["Original", "Resultat"] as const).map((v) => {
                          const on = (v === "Resultat") === resultat;
                          return (
                            <button
                              key={v}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => setResultat(v === "Resultat")}
                              className={`h-[24px] [@media(pointer:coarse)]:h-[40px] px-6 ${on ? "text-text-primary font-medium" : "text-text-tertiary hover:text-text-primary"}`}
                            >
                              {v}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* Rang i límits */}
                <div className="px-12 md:px-0 mt-8">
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
                    disabled={congelat}
                  />
                  <div className="mt-8">
                    <FilaLimit etiqueta="Entrada" temps={tall.inici} c={ctxEntrada} punt="entrada" disabled={congelat} onCanvia={(t) => canviaTall({ inici: t, fi: tall.fi }, "inici")} btn={btnPetit} />
                    <FilaLimit etiqueta="Sortida" temps={tall.fi} c={ctxSortida} punt="sortida" disabled={congelat} onCanvia={(t) => canviaTall({ inici: tall.inici, fi: t }, "fi")} btn={btnPetit} />
                  </div>
                  <div className="mt-4 flex items-center gap-4 -ml-6">
                    <button type="button" disabled={congelat} onClick={() => canviaTall({ inici: Math.max(0, torn.start - 0.5), fi: torn.end + 0.5 })} className={btnText}>
                      Ajusta a la intervenció
                    </button>
                    <button
                      type="button"
                      disabled={congelat}
                      onClick={() => {
                        const t = tallPerDefecte(torn.start, torn.end, durada);
                        canviaTall({ inici: t.inici, fi: t.fi });
                      }}
                      className={btnText}
                    >
                      Restableix
                    </button>
                  </div>
                  {inicial.llarga && (
                    <p className="mt-6 flex items-center gap-6 text-[12px] text-text-secondary">
                      <AlertTriangle size={12} className="text-amber-600 shrink-0" aria-hidden />
                      Intervenció de {durClip(torn.end - torn.start)}: es proposa el primer minut
                    </p>
                  )}
                </div>
              </div>

              {/* Propietats */}
              <div className="px-12 md:px-0 mt-16 md:mt-0 pb-16 md:pb-0 md:border-l md:border-border md:pl-20">
                {errorApi && (
                  <p role="alert" className="mb-12 flex items-start gap-6 text-[12px] text-red-700">
                    <AlertTriangle size={12} className="shrink-0 mt-[2px]" aria-hidden />
                    <span className="flex-1 min-w-0 break-words">{errorApi}</span>
                  </p>
                )}
                <fieldset disabled={congelat} className={`grid grid-cols-[72px_1fr] gap-y-12 gap-x-8 items-center min-w-0 ${congelat ? "opacity-60" : ""}`}>
                  <span id="clip-rapid-format" className="text-[12px] text-text-secondary">
                    Format
                  </span>
                  <div className="flex items-center gap-6 min-w-0">
                    <div role="radiogroup" aria-labelledby="clip-rapid-format" className="flex h-[28px] [@media(pointer:coarse)]:h-[40px] rounded-small border border-border overflow-hidden">
                      {(["9:16", "16:9"] as const).map((f) => {
                        const on = format === f;
                        return (
                          <button
                            key={f}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            title={f === "9:16" ? "Vertical · Reels, TikTok, Shorts" : "Horitzontal · YouTube, X, web"}
                            onClick={() => setFormat(f)}
                            className={`px-8 font-mono text-[12px] ${on ? "bg-slate-900 text-white" : "text-text-secondary hover:text-text-primary hover:bg-background"}`}
                          >
                            {f}
                          </button>
                        );
                      })}
                    </div>
                    <Popover
                      width={200}
                      trigger={(open, toggle) => (
                        <button
                          type="button"
                          onClick={toggle}
                          aria-expanded={open}
                          aria-haspopup="menu"
                          className={`inline-flex items-center gap-2 h-[28px] [@media(pointer:coarse)]:h-[40px] px-4 rounded-small text-[12px] hover:bg-background ${format === "1:1" || format === "4:5" ? "font-mono text-text-primary" : "text-text-secondary"}`}
                        >
                          {format === "1:1" || format === "4:5" ? format : "Més"} <ChevronDown size={12} aria-hidden />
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
                              title={FORMATS[f].us}
                              onClick={() => {
                                setFormat(f);
                                close();
                              }}
                            >
                              <span className="font-mono">{f}</span>
                            </MenuItem>
                          ))}
                        </div>
                      )}
                    </Popover>
                  </div>
                  {retall && (
                    <>
                      <span />
                      <button type="button" onClick={() => setRecorregut(0.5)} disabled={recorregut === 0.5} title="Centra l'enquadrament" className="justify-self-start -ml-6 h-[24px] [@media(pointer:coarse)]:h-[40px] px-6 rounded-[4px] text-[12px] font-medium text-brand hover:bg-background disabled:text-text-tertiary disabled:hover:bg-transparent">
                        Centra
                      </button>
                    </>
                  )}

                  <span id="clip-rapid-subs" className="text-[12px] text-text-secondary">
                    Subtítols
                  </span>
                  <div className="flex items-center gap-8 min-w-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={subtitols}
                      aria-labelledby="clip-rapid-subs"
                      onClick={() => setSubtitols((s) => !s)}
                      className={`relative shrink-0 w-[32px] h-[18px] [@media(pointer:coarse)]:w-[44px] [@media(pointer:coarse)]:h-[26px] rounded-full transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${subtitols ? "bg-brand" : "bg-slate-300"}`}
                    >
                      <span className={`absolute top-[2px] left-[2px] w-[14px] h-[14px] [@media(pointer:coarse)]:w-[22px] [@media(pointer:coarse)]:h-[22px] rounded-full bg-white transition-transform motion-reduce:transition-none ${subtitols ? "translate-x-[14px] [@media(pointer:coarse)]:translate-x-[18px]" : ""}`} />
                    </button>
                    {subtitols ? (
                      <select
                        value={plantilla}
                        onChange={(e) => {
                          plantillaTocada.current = true;
                          setPlantilla(e.target.value as PlantillaSubtitolsId);
                        }}
                        aria-label="Estil dels subtítols"
                        title={PLANTILLES_SUBTITOLS[plantilla].descripcio}
                        className={`${controlCls} h-[28px] [@media(pointer:coarse)]:h-[40px] min-w-0 flex-1`}
                      >
                        {PLANTILLA_SUBTITOLS_LIST.map((id) => (
                          <option key={id} value={id}>
                            {PLANTILLES_SUBTITOLS[id].label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span title="Sense subtítols" className="text-amber-600">
                        <AlertTriangle size={12} aria-label="Sense subtítols" />
                      </span>
                    )}
                  </div>

                  <label htmlFor="clip-rapid-ganxo" className="text-[12px] text-text-secondary">
                    Títol
                  </label>
                  <input id="clip-rapid-ganxo" value={ganxo} onChange={(e) => setGanxo(e.target.value)} maxLength={120} placeholder="Opcional" className={`${fieldCls} h-[28px] [@media(pointer:coarse)]:h-[44px] min-w-0`} />
                </fieldset>
              </div>
            </div>
          </div>

          {/* Peu: durada i progrés a l'esquerra, accions a la dreta */}
          <div className="flex items-center gap-8 min-h-[56px] md:h-[56px] px-12 md:px-20 py-8 md:py-0 pb-[max(8px,env(safe-area-inset-bottom))] md:pb-0 border-t border-border bg-surface shrink-0">
            <div className="flex-1 min-w-0" aria-live="polite">
              {exportant || creant ? (
                <PeuProgres est={est} creant={creant && !projecteId} onReintenta={reintenta} />
              ) : (
                <p className={`font-mono tabular-nums text-[12px] truncate ${massaCurt ? "text-red-700" : d > DURADA_LLARGA ? "text-amber-700" : "text-text-secondary"}`}>
                  {durClip(d)}
                  {massaCurt ? " · massa curt" : d > DURADA_LLARGA ? " · llarg per a Reels" : <span className="hidden sm:inline"> · {hms(tall.inici)} – {hms(tall.fi)}</span>}
                </p>
              )}
            </div>
            {llest ? (
              <>
                {teCompartirFitxers() && (
                  <ActionButton variant="secondary" onClick={comparteix} loading={compartint} className="h-[44px] md:h-[32px]">
                    Comparteix
                  </ActionButton>
                )}
                <ActionButton onClick={() => expUrl && descarregaUrl(expUrl, expNom)} className="h-[44px] md:h-[32px]">
                  Descarrega
                </ActionButton>
              </>
            ) : (
              <>
                <ActionButton variant="secondary" onClick={obreEditor} loading={obrintEditor} disabled={creant} title="Obre el clip a l'editor" className="flex-1 md:flex-none h-[44px] md:h-[32px]">
                  Obre a l&apos;editor
                </ActionButton>
                {!exportant && (
                  <ActionButton
                    onClick={() => void exporta()}
                    loading={creant}
                    disabled={massaCurt || obrintEditor}
                    title={massaCurt ? "El clip ha de durar almenys 3 s" : "Exporta (Ctrl+Intro)"}
                    className="flex-1 md:flex-none h-[44px] md:h-[32px]"
                  >
                    Exporta
                  </ActionButton>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </BodyPortal>
  );
}

function PeuProgres({ est, creant, onReintenta }: { est: ReturnType<typeof estatExport> | null; creant: boolean; onReintenta: () => void }) {
  if (creant || !est) {
    return <p className="text-[12px] text-text-secondary">Enviant…</p>;
  }
  if (est.estat === "error") {
    return (
      <p className="flex items-center gap-6 text-[12px] min-w-0" role="alert">
        <span className="text-red-700 truncate" title={est.error ?? undefined}>
          {est.text}
        </span>
        <button type="button" onClick={onReintenta} className="shrink-0 font-medium text-brand hover:underline">
          Torna-ho a provar
        </button>
      </p>
    );
  }
  if (est.estat === "llest") return <p className="text-[12px] text-text-secondary">Exportat</p>;
  return (
    <div className="min-w-0">
      <p className="font-mono tabular-nums text-[12px] text-text-secondary truncate">
        <span className="font-sans">{est.text}</span>
        {est.pct !== null && ` · ${est.pct} %`}
      </p>
      <div className="mt-4 h-[2px] w-[120px] max-w-full bg-slate-100" role="progressbar" aria-label={est.text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={est.pct ?? undefined}>
        <div className="h-full bg-brand transition-[width] motion-reduce:transition-none" style={{ width: `${est.pct ?? 0}%` }} />
      </div>
    </div>
  );
}

function FilaLimit({
  etiqueta,
  temps,
  c,
  punt,
  disabled,
  onCanvia,
  btn,
}: {
  etiqueta: string;
  temps: number;
  c: ReturnType<typeof contextDelTall>;
  punt: "entrada" | "sortida";
  disabled: boolean;
  onCanvia: (t: number) => void;
  btn: string;
}) {
  // A l'entrada, el que queda dins és el «després»; a la sortida, l'«abans»
  const dins = punt === "entrada" ? c.despres : c.abans;
  return (
    <div className="flex items-center gap-6 min-h-[28px] text-[12px] min-w-0">
      <span className="w-[52px] shrink-0 text-text-secondary">{etiqueta}</span>
      <span className="shrink-0 font-mono tabular-nums text-text-primary" title={tc(temps)}>
        {hms(temps)}
      </span>
      <span className="shrink-0 flex items-center">
        <button type="button" disabled={disabled} onClick={() => onCanvia(temps - 5)} aria-label={`${etiqueta} 5 segons abans`} className={btn}>
          −5
        </button>
        <button type="button" disabled={disabled} onClick={() => onCanvia(temps + 5)} aria-label={`${etiqueta} 5 segons després`} className={btn}>
          +5
        </button>
      </span>
      <span className="hidden sm:block flex-1 min-w-0 truncate text-text-secondary">{dins ? `«…${dins}…»` : ""}</span>
      {c.enmig && (
        <span className="shrink-0 flex items-center gap-4 text-text-secondary">
          <AlertTriangle size={12} className="text-amber-600" aria-hidden />
          <span className="hidden md:inline">Talla una frase</span>
          {!disabled && c.ajust != null && (
            <button type="button" onClick={() => onCanvia(c.ajust!)} className="font-medium text-brand hover:underline">
              Ajusta
            </button>
          )}
        </span>
      )}
    </div>
  );
}
