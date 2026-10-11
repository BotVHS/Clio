"use client";

/**
 * Editor de vídeo d'Altaveu: capa de pantalla completa en «mode estudi» fosc
 * (docs/altaveu/disseny.md §5-6, §18). Escriptori: layout NLE (transcripció ·
 * visor · inspector, línia de temps a baix). Mòbil: visor a dalt, transport,
 * línia de temps compacta amb capçal fix i barra d'eines amb fulls inferiors.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, History, Loader2, Megaphone, PanelLeftOpen, RotateCcw } from "lucide-react";
import { type ClipDetall, type FormatClip, type RegidorRetol } from "@/lib/altaveu";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { BarraProgres } from "@/components/municipi/plens/ui";
import { ActionButton, EmptyState, Modal } from "@/components/municipi/tauler/ui";
import { AltaveuApiError, altaveuFetch, useAltaveuMutacions, useClip } from "../useAltaveu";
import { estatClip } from "../estats";
import { ESTUDI } from "../estudi";
import { ConfirmaDialog } from "../comuns";
import { EditorProvider, type EditorCtxValue, type Eina, type InfoParlant, type Seleccio } from "./EditorContext";
import { useEdicio } from "./useEdicio";
import { usePlayer } from "./usePlayer";
import { useDreceres } from "./useDreceres";
import { ambVersio, objectiusImantacio, paraulesContext, limitsMaterial } from "./util";
import { EditorTopBar } from "./EditorTopBar";
import { Visor } from "./Visor";
import { Transport, TransportMobil } from "./Transport";
import { Timeline } from "./timeline/Timeline";
import { Inspector } from "./Inspector";
import { TranscripcioSync } from "./TranscripcioSync";
import { BarraAmplia, BarraEines, BarraRetall, EINES_BARRA, EinaFull } from "./EinesMobil";
import { DreceresDialog } from "./DreceresDialog";

const COLOR_SENSE_GRUP = "#64748b";

function useMedia(q: string, inicial = false): boolean {
  const [v, setV] = useState(inicial);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const f = () => setV(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [q]);
  return v;
}

/** Carrega les fonts dels subtítols (mateixos TTF que libass) si existeixen. */
function useFontsAltaveu() {
  useEffect(() => {
    if (document.getElementById("altaveu-fonts")) return;
    let viu = true;
    fetch("/fonts/altaveu/fonts.css", { method: "HEAD" })
      .then((r) => {
        if (!viu || !r.ok || document.getElementById("altaveu-fonts")) return;
        const l = document.createElement("link");
        l.id = "altaveu-fonts";
        l.rel = "stylesheet";
        l.href = "/fonts/altaveu/fonts.css";
        document.head.appendChild(l);
      })
      .catch(() => null);
    return () => {
      viu = false;
    };
  }, []);
}

function useBloqueigScroll() {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
}

export function EditorAltaveu({ id }: { id: string }) {
  const { basePath } = useMunicipi();
  const q = useClip(id);
  useFontsAltaveu();

  if (q.isError && q.error instanceof AltaveuApiError && (q.error.status === 404 || q.error.status === 403)) {
    return (
      <div className="max-w-[560px] rounded-card border border-border bg-surface shadow-card">
        <EmptyState
          icon={<Megaphone size={20} aria-hidden />}
          title="Aquest clip no existeix o no hi tens accés"
          action={
            <Link href={`${basePath}/altaveu`} className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover">
              Torna a Altaveu
            </Link>
          }
        />
      </div>
    );
  }
  if (q.isError) return <EditorError onRetry={() => q.refetch()} missatge={q.error instanceof Error ? q.error.message : null} />;
  if (!q.data) return <EditorEsquelet />;
  return <EditorCarregat clip={q.data} refetch={() => q.refetch().then((r) => r.data ?? null)} />;
}

function Capa({ children }: { children: React.ReactNode }) {
  useBloqueigScroll();
  return <div className={`fixed inset-0 z-[100] flex flex-col h-[100dvh] ${ESTUDI.app}`}>{children}</div>;
}

function EditorEsquelet() {
  const pulse = "bg-slate-800/60 animate-pulse motion-reduce:animate-none";
  return (
    <Capa>
      <div className="h-48 shrink-0 flex items-center gap-12 px-12 border-b border-slate-800 bg-slate-900" aria-busy="true" aria-label="Carregant l'editor">
        <span className={`w-[64px] h-[14px] rounded-[6px] ${pulse}`} />
        <span className={`w-[160px] h-[14px] rounded-[6px] ${pulse}`} />
        <span className="flex-1" />
        <span className={`w-[80px] h-[32px] rounded-[6px] ${pulse}`} />
      </div>
      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 flex items-center justify-center p-16">
          <div className={`h-full max-h-[70%] aspect-[9/16] rounded-[4px] bg-slate-900 ring-1 ring-white/10`} />
        </div>
        <div className="hidden lg:block w-[348px] border-l border-slate-800 bg-slate-900 p-16 space-y-12">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={`h-[12px] rounded-[4px] ${pulse}`} style={{ width: `${90 - i * 12}%` }} />
          ))}
        </div>
      </div>
      <div className="h-[160px] lg:h-[240px] shrink-0 border-t border-slate-800 bg-slate-900 p-12 space-y-8">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`h-[24px] rounded-[4px] ${pulse}`} />
        ))}
      </div>
    </Capa>
  );
}

function EditorError({ onRetry, missatge }: { onRetry: () => void; missatge: string | null }) {
  const { basePath } = useMunicipi();
  return (
    <Capa>
      <div className="flex-1 flex flex-col items-center justify-center gap-12 p-24 text-center" role="alert">
        <AlertTriangle size={24} className="text-red-300" aria-hidden />
        <p className="text-[15px] font-semibold">No s&apos;ha pogut obrir el clip.</p>
        {missatge && <p className="text-[12px] text-slate-400 max-w-[420px]">{missatge}</p>}
        <div className="flex gap-8">
          <button type="button" onClick={onRetry} className={`${ESTUDI.botoPrimari} h-[36px] px-14 text-[13px]`}>
            <RotateCcw size={14} aria-hidden /> Torna-ho a provar
          </button>
          <Link href={`${basePath}/altaveu`} className={`${ESTUDI.botoSecundari} h-[36px] px-14 text-[13px]`}>
            Torna a la cua
          </Link>
        </div>
      </div>
    </Capa>
  );
}

function EditorCarregat({ clip, refetch }: { clip: ClipDetall; refetch: () => Promise<ClipDetall | null> }) {
  const { basePath, can, apiBase } = useMunicipi();
  const router = useRouter();
  const ed = useEdicio(clip);
  const e = ed.edicio;
  const escriptori = useMedia("(min-width: 1024px)", true);
  const xl = useMedia("(min-width: 1280px)", true);
  const lateral = useMedia("(min-width: 900px) and (orientation: landscape)");
  const mobil = !escriptori;
  const { accio, exportar } = useAltaveuMutacions();

  // Vídeo de previsualització (versionat: canvia en ampliar la font)
  const proxyUrl = clip.font ? ambVersio(clip.font.proxyUrl, clip.font) : null;
  const player = usePlayer({ trams: e.trams, fontInici: clip.font?.inici ?? null, proxyUrl, fps: clip.font?.fps ?? null, tInicial: e.trams[0]?.inici ?? clip.tallInici });

  const [eina, setEinaState] = useState<Eina | null>(null);
  const einaEfectiva: Eina | null = eina ?? (mobil ? null : "retall");
  const [seleccio, setSeleccio] = useState<Seleccio>(null);
  const [imantacio, setImantacio] = useState(true);
  const [guies, setGuies] = useState(false);
  const [vistaFont, setVistaFont] = useState(false);
  const [formatsExport, setFormatsExport] = useState<FormatClip[]>(() => {
    const s = new Set<FormatClip>([clip.edicio.formatActiu, ...clip.exportarEnLlest, ...clip.exportacions.map((x) => x.format)]);
    return Array.from(s);
  });
  const [transPlegada, setTransPlegada] = useState(false);
  const [inspPlegat, setInspPlegat] = useState(false);
  const [dreceres, setDreceres] = useState(false);
  const [avisMsg, setAvisMsg] = useState<{ t: string; n: number } | null>(null);
  const [ajustaToken, setAjustaToken] = useState(0);
  const [zoomToken, setZoomToken] = useState({ f: 1, n: 0 });
  const [exportant, setExportant] = useState(false);
  const [confirmaSortir, setConfirmaSortir] = useState(false);
  const [timelineH, setTimelineH] = useState(240);

  useEffect(() => {
    const v = Number(localStorage.getItem("altaveu.timelineH"));
    if (v >= 160) setTimelineH(Math.min(v, Math.round(window.innerHeight * 0.5)));
  }, []);

  const avisa = useCallback((t: string) => setAvisMsg((p) => ({ t, n: (p?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!avisMsg) return;
    const id = window.setTimeout(() => setAvisMsg(null), 2600);
    return () => window.clearTimeout(id);
  }, [avisMsg]);

  // Avís quan la font arriba (PREPARANT → LLEST)
  const teniaFont = useRef(!!clip.font);
  useEffect(() => {
    if (clip.font && !teniaFont.current) avisa("Vídeo a punt: ja pots fer l'enquadrament precís");
    teniaFont.current = !!clip.font;
  }, [clip.font, avisa]);

  const fIni = clip.font?.inici;
  const fFi = clip.font?.fi;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const material = useMemo(() => limitsMaterial(clip), [fIni, fFi, clip.context.inici, clip.context.fi, clip.duradaPle, clip.tallInici, clip.tallFi]);
  const vista = useMemo(() => {
    if (!clip.font) return material;
    const marge = 30;
    return { inici: Math.max(0, material.inici - marge), fi: clip.duradaPle ? Math.min(clip.duradaPle, material.fi + marge) : material.fi + marge };
  }, [clip.font, clip.duradaPle, material.inici, material.fi]); // eslint-disable-line react-hooks/exhaustive-deps

  const paraules = useMemo(() => paraulesContext(clip.context.segments), [clip.context.segments]);
  const objectius = useMemo(
    () => objectiusImantacio({ paraules: paraules.totes, segments: clip.context.segments, plans: clip.plans, original: { inici: clip.origenInici, fi: clip.origenFi } }),
    [paraules.totes, clip.context.segments, clip.plans, clip.origenInici, clip.origenFi],
  );
  const regidorsRetol: RegidorRetol[] = useMemo(
    () =>
      clip.regidors.map((r) => ({
        id: r.id,
        nom: r.nom,
        linia2: [r.grup?.sigles || r.grup?.nom, r.carrec].filter(Boolean).join(" · ") || undefined,
        color: r.grup?.color || COLOR_SENSE_GRUP,
      })),
    [clip.regidors],
  );
  const parlant = useMemo(() => {
    const cache = new Map<string, InfoParlant>();
    const numSpeaker = new Map<string, number>();
    return (p: string | null): InfoParlant => {
      const k = p ?? "";
      const c = cache.get(k);
      if (c) return c;
      let info: InfoParlant;
      const r = p ? clip.regidors.find((x) => x.id === p) : null;
      if (r) info = { nom: r.nom, color: r.grup?.color || COLOR_SENSE_GRUP, grup: r.grup?.sigles || r.grup?.nom || null };
      else if (!p) info = { nom: "Parlant", color: "#475569", grup: null };
      else {
        const m = /(\d+)$/.exec(p);
        const n = m ? Number(m[1]) + 1 : (numSpeaker.get(p) ?? numSpeaker.size + 1);
        numSpeaker.set(p, n);
        info = { nom: `Parlant ${n}`, color: "#475569", grup: null };
      }
      cache.set(k, info);
      return info;
    };
  }, [clip.regidors]);

  const potEditar = can("altaveu", "EDIT") && clip.permisos.editar;

  const amplia = useCallback(
    (costat: "abans" | "despres", s: number) => {
      if (!clip.font) return;
      if (clip.estat !== "LLEST") {
        avisa(clip.estat === "AMPLIANT" ? "Ja s'està descarregant més material" : "Cal que el vídeo estigui preparat per ampliar-lo");
        return;
      }
      const inici = costat === "abans" ? Math.max(0, material.inici - s) : material.inici;
      const fi = costat === "despres" ? (clip.duradaPle ? Math.min(clip.duradaPle, material.fi + s) : material.fi + s) : material.fi;
      accio.mutate(
        { id: clip.id, accio: "ampliar", inici, fi },
        {
          onSuccess: () => avisa(costat === "abans" ? `Descarregant ${s} s anteriors…` : `Descarregant ${s} s posteriors…`),
          onError: (err) => avisa(err instanceof Error ? err.message : "No s'ha pogut ampliar la font"),
        },
      );
    },
    [accio, clip.id, clip.font, clip.estat, clip.duradaPle, material.inici, material.fi, avisa],
  );

  const llancaExport = useCallback(
    async (formats: FormatClip[]) => {
      if (!formats.length) return false;
      setExportant(true);
      try {
        const revisio = await ed.desaAra();
        await exportar.mutateAsync({ id: clip.id, formats, revisio });
        avisa(formats.length === 1 ? `Exportació ${formats[0]} a la cua` : `${formats.length} exportacions a la cua`);
        setEinaState("exporta");
        return true;
      } catch (err) {
        avisa(err instanceof Error ? `No s'ha pogut exportar: ${err.message}` : "No s'ha pogut exportar");
        return false;
      } finally {
        setExportant(false);
      }
    },
    [ed, exportar, clip.id, avisa],
  );

  const surt = useCallback(async () => {
    if (ed.estatDesat !== "desat") {
      try {
        await ed.desaAra();
      } catch {
        setConfirmaSortir(true);
        return;
      }
    }
    router.push(`${basePath}/altaveu`);
  }, [ed, router, basePath]);

  const setEina = useCallback((x: Eina | null) => setEinaState(x), []);

  const ctx: EditorCtxValue = {
    clip,
    ed,
    e,
    format: e.formatActiu,
    player,
    proxyUrl,
    material,
    vista,
    paraules,
    objectius,
    regidorsRetol,
    parlant,
    eina: einaEfectiva,
    setEina,
    seleccio,
    setSeleccio,
    imantacio,
    setImantacio,
    guies,
    setGuies,
    vistaFont,
    setVistaFont,
    formatsExport,
    setFormatsExport,
    mobil,
    potEditar,
    avisa,
    amplia,
    ampliant: accio.isPending || clip.estat === "AMPLIANT",
    ajustaTimeline: () => setAjustaToken((n) => n + 1),
    ajustaToken,
    zoomTimeline: (f) => setZoomToken((z) => ({ f, n: z.n + 1 })),
    zoomToken,
    exporta: () => setEinaState("exporta"),
    llancaExport,
    exportant,
    obreDreceres: () => setDreceres(true),
  };

  const ambTranscripcioRail = escriptori && (!xl || transPlegada);
  useDreceres(ctx, {
    onEsc: () => {
      if (mobil && eina) setEinaState(null);
      else surt();
    },
    plegaTranscripcio: () => setTransPlegada((v) => !v),
    plegaInspector: () => setInspPlegat((v) => !v),
    ambTranscripcioRail,
  });

  // Conflicte (409): recarrega o sobreescriu
  const [resolent, setResolent] = useState(false);
  const [amagaConflicte, setAmagaConflicte] = useState(false);
  const recarrega = async () => {
    setResolent(true);
    const c = await refetch();
    if (c) ed.reinicia(c);
    setResolent(false);
  };
  const sobreescriu = async () => {
    setResolent(true);
    try {
      const c = await altaveuFetch<ClipDetall>(`${apiBase}/altaveu/clips/${encodeURIComponent(clip.id)}`);
      ed.sobreescriu(c.revisio);
    } finally {
      setResolent(false);
    }
  };

  // Redimensionar la línia de temps (escriptori)
  const iniciaRedim = (ev: React.PointerEvent) => {
    ev.preventDefault();
    const y0 = ev.clientY;
    const h0 = timelineH;
    const mv = (m: PointerEvent) => setTimelineH(Math.max(160, Math.min(Math.round(window.innerHeight * 0.5), h0 - (m.clientY - y0))));
    const up = () => {
      window.removeEventListener("pointermove", mv);
      window.removeEventListener("pointerup", up);
      setTimelineH((h) => {
        localStorage.setItem("altaveu.timelineH", String(h));
        return h;
      });
    };
    window.addEventListener("pointermove", mv);
    window.addEventListener("pointerup", up);
  };

  const visorRef = useRef<HTMLDivElement>(null);
  const pantallaCompleta = () => {
    const el = visorRef.current;
    if (!el) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => null);
    else el.requestFullscreen?.().catch(() => null);
  };

  const ec = estatClip(clip);
  const bannerPrep = !clip.font && (clip.estat === "PENDENT" || clip.estat === "DESCARREGANT" || clip.estat === "PREPARANT");

  const banners = (
    <>
      {bannerPrep && (
        <div className="shrink-0 min-h-[36px] px-12 py-6 flex flex-wrap items-center gap-x-10 gap-y-4 bg-sky-500/10 border-b border-sky-400/30 text-sky-100 text-[12px]" role="status" aria-live="polite">
          <Loader2 size={13} className="animate-spin motion-reduce:animate-none" aria-hidden />
          <span className="flex-1 min-w-[180px]">
            Preparant el vídeo per editar{ec.fase ? ` · ${ec.fase}` : ""}
            {clip.estat !== "PENDENT" ? ` · ${Math.round(clip.progres)} %` : ""}
          </span>
          <BarraProgres value={clip.progres} label="Preparació del vídeo" barCls="bg-sky-400" height={3} indeterminate={clip.estat === "PENDENT"} className="!bg-white/10 max-w-[200px]" />
        </div>
      )}
      {ed.esborrany && (
        <div className="shrink-0 px-12 py-6 flex flex-wrap items-center gap-8 bg-amber-500/10 border-b border-amber-400/30 text-amber-100 text-[12px]" role="status">
          <History size={13} aria-hidden />
          <span className="flex-1 min-w-[180px]">Hi ha canvis d&apos;una sessió anterior que no es van desar.</span>
          <button type="button" onClick={ed.recuperaEsborrany} className="h-[28px] px-10 rounded-small font-semibold bg-amber-400/20 hover:bg-amber-400/30">
            Recupera&apos;ls
          </button>
          <button type="button" onClick={ed.descartaEsborrany} className="h-[28px] px-10 rounded-small hover:bg-white/10">
            Descarta
          </button>
        </div>
      )}
      {ed.estatDesat === "conflicte" && amagaConflicte && (
        <div className="shrink-0 px-12 py-6 flex flex-wrap items-center gap-8 bg-amber-500/10 border-b border-amber-400/30 text-amber-100 text-[12px]" role="alert">
          <AlertTriangle size={13} aria-hidden />
          <span className="flex-1 min-w-[180px]">Conflicte d&apos;edició: els teus canvis no es desaran fins que el resolguis.</span>
          <button type="button" onClick={() => setAmagaConflicte(false)} className="h-[28px] px-10 rounded-small font-semibold bg-amber-400/20 hover:bg-amber-400/30">
            Resol
          </button>
        </div>
      )}
      {!potEditar && (
        <div className="shrink-0 h-[32px] px-12 flex items-center gap-6 bg-white/5 border-b border-slate-800 text-[12px] text-slate-300">Mode lectura: no tens permís per editar aquest clip.</div>
      )}
    </>
  );

  const avisFlotant = avisMsg && (
    <div key={avisMsg.n} className="pointer-events-none fixed left-1/2 -translate-x-1/2 top-[56px] z-[120] px-12 py-6 rounded-pill bg-slate-800 border border-slate-700 text-[12px] text-slate-100 shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
      {avisMsg.t}
    </div>
  );

  const dialegs = (
    <>
      <p className="sr-only" aria-live="polite">
        {avisMsg?.t ?? ""}
      </p>
      <DreceresDialog open={dreceres} onClose={() => setDreceres(false)} />
      <Modal open={ed.estatDesat === "conflicte" && !amagaConflicte} onClose={() => setAmagaConflicte(true)} title="Algú altre ha editat aquest clip" width={460}>
        <p className="text-[13px] text-text-secondary leading-relaxed">
          Mentre editaves, una altra persona ha desat canvis en aquest clip. Pots carregar la seva versió (perdràs els teus canvis recents) o desar la teva per sobre.
        </p>
        <div className="flex flex-wrap justify-end gap-8 mt-18">
          <ActionButton variant="secondary" disabled={resolent} onClick={recarrega}>
            Carrega la seva versió
          </ActionButton>
          <ActionButton loading={resolent} onClick={sobreescriu}>
            Desa la meva versió
          </ActionButton>
        </div>
      </Modal>
      <ConfirmaDialog
        open={confirmaSortir}
        title="Tancar l'editor?"
        text="Hi ha canvis que encara no s'han desat."
        confirmLabel="Tanca igualment"
        cancelLabel="Continua editant"
        onConfirm={() => {
          setConfirmaSortir(false);
          router.push(`${basePath}/altaveu`);
        }}
        onClose={() => setConfirmaSortir(false)}
      />
    </>
  );

  if (mobil) {
    const full = einaEfectiva && !EINES_BARRA.includes(einaEfectiva) ? einaEfectiva : null;
    return (
      <EditorProvider value={ctx}>
        <Capa>
          <EditorTopBar onSurt={surt} onDreceres={() => setDreceres(true)} />
          {banners}
          <div className={`flex-1 min-h-0 flex ${full && lateral ? "flex-row" : "flex-col"}`}>
            <div className="flex-1 min-w-0 min-h-0 flex flex-col">
              <div ref={visorRef} className={`flex-1 ${full && !lateral ? "min-h-[20dvh]" : "min-h-[30dvh]"}`}>
                <Visor />
              </div>
              <TransportMobil onFormat={() => setEinaState("format")} />
              {(!full || lateral) && (
                <>
                  <div className="h-[124px] shrink-0 border-t border-slate-800">
                    <Timeline mobil />
                  </div>
                  {einaEfectiva === "retall" ? <BarraRetall /> : einaEfectiva === "amplia" ? <BarraAmplia /> : <BarraEines />}
                </>
              )}
            </div>
            {full && <EinaFull key={full} eina={full} lateral={lateral} />}
          </div>
          {avisFlotant}
          {dialegs}
        </Capa>
      </EditorProvider>
    );
  }

  const ambColumnaTrans = xl && !transPlegada;
  return (
    <EditorProvider value={ctx}>
      <Capa>
        <EditorTopBar onSurt={surt} onDreceres={() => setDreceres(true)} />
        {banners}
        <div
          className="flex-1 min-h-0 grid"
          style={{ gridTemplateColumns: `${ambColumnaTrans ? "320px " : ""}minmax(0,1fr) ${inspPlegat ? "48px" : "348px"}` }}
        >
          {ambColumnaTrans && (
            <aside className="min-h-0 border-r border-slate-800" aria-label="Transcripció">
              <TranscripcioSync onTanca={() => setTransPlegada(true)} />
            </aside>
          )}
          <main className="min-w-0 min-h-0 flex flex-col relative">
            {xl && transPlegada && (
              <button
                type="button"
                onClick={() => setTransPlegada(false)}
                aria-label="Mostra la transcripció"
                title="Mostra la transcripció (Ctrl+[)"
                className={`${ESTUDI.icona} absolute top-8 left-8 z-10 w-[32px] h-[32px]`}
              >
                <PanelLeftOpen size={15} aria-hidden />
              </button>
            )}
            <div ref={visorRef} className="flex-1 min-h-0 bg-slate-950">
              <Visor />
            </div>
            <Transport onPantallaCompleta={pantallaCompleta} />
          </main>
          <Inspector ambTranscripcio={ambTranscripcioRail} plegat={inspPlegat} onPlega={() => setInspPlegat((v) => !v)} />
        </div>
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Redimensiona la línia de temps"
          onPointerDown={iniciaRedim}
          className="h-[6px] shrink-0 cursor-row-resize bg-slate-900 border-t border-slate-800 flex items-center justify-center touch-none hover:bg-slate-800"
        >
          <span className="w-[32px] h-[2px] rounded-full bg-slate-600" aria-hidden />
        </div>
        <div className="shrink-0" style={{ height: timelineH }}>
          <Timeline mobil={false} />
        </div>
        {avisFlotant}
        {dialegs}
      </Capa>
    </EditorProvider>
  );
}
