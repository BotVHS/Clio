"use client";

/**
 * Gravació de veu en off (docs/altaveu/v2-pla.md §11.1):
 * micròfon amb cancel·lació d'eco i reducció de soroll → compte enrere de 3 s →
 * la línia de temps es reprodueix sense so (o amb so, si s'escolta amb
 * auriculars) i es mostra l'ona en directe → en aturar, clip provisional
 * reproduïble a l'instant (blob local) que es puja per trossos com a recurs
 * GRAVACIO; quan el servidor el té, se substitueix el `recursId`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { insereixClip } from "@/lib/altaveu/accions-edicio";
import type { RecursDetall } from "@/lib/altaveu/api";
import { nouId } from "@/lib/altaveu/base";
import { audioDeClipDefecte, type ClipAudio, type EdicioV2 } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { formatTC } from "../format";
import { PREFIX_LOCAL } from "../useEdicio";
import { BotoIcona, BotoPrimari, BotoText, FOCUS, Interruptor } from "../ui";

type Estat = { fase: "inici" } | { fase: "compte"; n: number } | { fase: "gravant"; inici: number } | { fase: "pujant"; f: number } | { fase: "error"; text: string };

function tipusMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) if (MediaRecorder.isTypeSupported(m)) return m;
  return "";
}

/** Recurs provisional (local) per a un blob gravat */
export function recursLocal(id: string, durada: number, blobUrl: string, nom: string): RecursDetall {
  const ara = new Date().toISOString();
  return {
    id,
    tipus: "AUDIO",
    nom,
    origenTipus: "GRAVACIO",
    origenRef: null,
    estat: "PREPARANT",
    progres: 0,
    fase: null,
    error: null,
    posicioCua: null,
    durada,
    amplada: null,
    alcada: null,
    posterUrl: null,
    spriteUrl: null,
    ambit: null,
    visibilitat: "PRIVAT",
    propietari: null,
    mida: null,
    usos: 1,
    createdAt: ara,
    updatedAt: ara,
    fps: null,
    teVideo: false,
    teAudio: true,
    origenInici: null,
    origenFi: null,
    fitxerOffset: 0,
    fitxerRevisio: 0,
    origenMeta: null,
    pleId: null,
    espaiParlamentId: null,
    urls: { font: blobUrl },
    spriteMeta: null,
    plans: [],
    parla: null,
    duradaOrigen: null,
  };
}

function substitueixRecurs(e: EdicioV2, de: string, a: string): EdicioV2 {
  return {
    ...e,
    pistes: e.pistes.map((p) => ({ ...p, clips: p.clips.map((c) => ("recursId" in c && c.recursId === de ? { ...c, recursId: a } : c)) })) as EdicioV2["pistes"],
  };
}

export function VeuEnOff({ pistaId, onTanca }: { pistaId: string | null; onTanca: () => void }) {
  const { rep, ed, e, dades, projecte, afegeixRecurs, avisa, selecciona, mobil } = useEditor();
  const [estat, setEstat] = useState<Estat>({ fase: "inici" });
  const [auriculars, setAuriculars] = useState(false);
  const [ara, setAra] = useState(0);
  const flux = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const trossos = useRef<Blob[]>([]);
  const ctxA = useRef<AudioContext | null>(null);
  const analitzador = useRef<AnalyserNode | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  const t0 = useRef(0);
  const pics = useRef<number[]>([]);

  const allibera = useCallback(() => {
    cancelAnimationFrame(raf.current);
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
    ctxA.current?.close().catch(() => undefined);
    ctxA.current = null;
    rep.setSilenci(false);
  }, [rep]);
  useEffect(() => () => allibera(), [allibera]);

  const dibuixa = useCallback(() => {
    const an = analitzador.current;
    const cv = canvas.current;
    if (an && cv) {
      const dades8 = new Uint8Array(an.fftSize);
      an.getByteTimeDomainData(dades8);
      let mx = 0;
      for (const v of dades8) mx = Math.max(mx, Math.abs(v - 128));
      pics.current.push(mx / 128);
      if (pics.current.length > 240) pics.current.shift();
      const ctx = cv.getContext("2d");
      if (ctx) {
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.fillStyle = "#8DA2B8";
        const n = pics.current.length;
        for (let i = 0; i < n; i++) {
          const h = Math.max(1, pics.current[i] * cv.height);
          ctx.fillRect(cv.width - (n - i) * 2, (cv.height - h) / 2, 1, h);
        }
      }
    }
    setAra(rep.t);
    raf.current = requestAnimationFrame(dibuixa);
  }, [rep]);

  const comenca = async () => {
    const mime = tipusMime();
    if (!navigator.mediaDevices?.getUserMedia || !mime) {
      setEstat({ fase: "error", text: "Aquest navegador no pot gravar àudio." });
      return;
    }
    try {
      flux.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setEstat({ fase: "error", text: "No hi ha permís per fer servir el micròfon. Activa'l a la configuració del navegador i torna-ho a provar." });
      return;
    }
    try {
      const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctxA.current = new C();
      const an = ctxA.current.createAnalyser();
      an.fftSize = 1024;
      ctxA.current.createMediaStreamSource(flux.current).connect(an);
      analitzador.current = an;
    } catch {
      /* sense ona en directe */
    }
    if (rep.estatActual.reproduint) rep.pausa();
    t0.current = rep.t;
    for (let n = 3; n > 0; n--) {
      setEstat({ fase: "compte", n });
      await new Promise((r) => setTimeout(r, 1000));
    }
    trossos.current = [];
    const r = new MediaRecorder(flux.current, { mimeType: mime });
    r.ondataavailable = (ev) => ev.data.size && trossos.current.push(ev.data);
    rec.current = r;
    r.start(250);
    rep.setSilenci(!auriculars);
    rep.seek(t0.current);
    rep.reprodueix();
    setEstat({ fase: "gravant", inici: performance.now() });
    pics.current = [];
    raf.current = requestAnimationFrame(dibuixa);
  };

  const atura = async () => {
    const r = rec.current;
    if (!r || estat.fase !== "gravant") return;
    const durada = Math.max(0.2, (performance.now() - estat.inici) / 1000);
    const fet = new Promise<void>((res) => (r.onstop = () => res()));
    r.stop();
    rep.pausa();
    await fet;
    allibera();
    const blob = new Blob(trossos.current, { type: r.mimeType });
    const local = `${PREFIX_LOCAL}${nouId("g")}`;
    const url = URL.createObjectURL(blob);
    const n = e.pistes.flatMap((p) => p.clips).filter((c) => "recursId" in c && typeof c.recursId === "string").length + 1;
    const nom = `Veu en off ${n}`;
    afegeixRecurs(recursLocal(local, durada, url, nom), url);
    const clip: ClipAudio = { id: nouId("c"), tipus: "audio", inici: t0.current, recursId: local, entrada: 0, sortida: Math.round(durada * 1000) / 1000, velocitat: 1, audio: audioDeClipDefecte("veu"), nom };
    const veu = pistaId ?? e.pistes.find((p) => p.tipus === "audio" && p.rol === "veu")?.id ?? null;
    ed.canvia("Grava veu en off", (x) => insereixClip(x, clip, { pistaId: veu, t: t0.current }));
    selecciona([clip.id]);
    setEstat({ fase: "pujant", f: 0 });
    try {
      const recurs = await dades.pujaGravacio(blob, { nom, espaiSlug: projecte.ambit?.slug ?? null, projecteId: projecte.id }, (f) => setEstat({ fase: "pujant", f }));
      afegeixRecurs(recurs, url);
      ed.canvia("Gravació pujada", (x) => substitueixRecurs(x, local, recurs.id));
      avisa("Gravació desada");
      onTanca();
    } catch {
      setEstat({ fase: "error", text: "La gravació s'ha afegit, però no s'ha pogut pujar. No es desarà fins que es pugi." });
    }
  };

  const titol = estat.fase === "gravant" ? "Gravant" : estat.fase === "pujant" ? "Pujant la gravació" : "Veu en off";
  return (
    <div role="dialog" aria-modal="true" aria-label="Veu en off" className={`fixed inset-0 z-[80] flex ${mobil ? "items-end" : "items-center justify-center"} bg-black/50`}>
      <div className={`${mobil ? "w-full rounded-t-[8px]" : "w-[360px] rounded-[6px]"} bg-studio-2 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)]`}>
        <div className="h-36 px-12 flex items-center gap-8 border-b border-studio-line">
          <h2 className="flex-1 text-[13px] font-semibold text-studio-text">{titol}</h2>
          {estat.fase !== "gravant" && estat.fase !== "pujant" && <BotoIcona icona={X} label="Tanca" onClick={onTanca} />}
        </div>
        <div className="p-12 space-y-12" aria-live="polite">
          {estat.fase === "inici" && (
            <>
              <p className="text-[12px] text-studio-text-2">
                Comença al capçal (<span className="font-mono">{formatTC(rep.t)}</span>).
              </p>
              <label className="flex items-center justify-between text-[12px] text-studio-text-2">
                Escolta amb auriculars
                <Interruptor label="Escolta amb auriculars" actiu={auriculars} onChange={setAuriculars} />
              </label>
              <div className="flex justify-end">
                <BotoPrimari onClick={comenca}>
                  <Mic size={14} aria-hidden /> Grava
                </BotoPrimari>
              </div>
            </>
          )}
          {estat.fase === "compte" && <p className="text-center font-mono text-[40px] text-studio-text py-12">{estat.n}</p>}
          {estat.fase === "gravant" && (
            <>
              <div className="flex items-center gap-8">
                <span className="w-8 h-8 rounded-full bg-danger motion-safe:animate-pulse" aria-hidden />
                <span className="font-mono text-[13px] text-studio-text">{formatTC(ara - t0.current)}</span>
                <span className="font-mono text-[11px] text-studio-text-3">capçal {formatTC(ara)}</span>
              </div>
              <canvas ref={canvas} width={336} height={48} className="w-full h-[48px] bg-studio-0 rounded-[4px]" aria-hidden />
              <div className="flex justify-end">
                <button type="button" onClick={atura} className={`h-32 px-12 inline-flex items-center gap-6 rounded-[4px] bg-studio-4 hover:bg-studio-3 text-[12px] text-studio-text ${FOCUS}`}>
                  <Square size={12} className="fill-current text-danger" aria-hidden /> Atura
                </button>
              </div>
            </>
          )}
          {estat.fase === "pujant" && (
            <div>
              <div className="flex justify-between font-mono text-[11px] text-studio-text-2 mb-4">
                <span>Pujant</span>
                <span>{Math.round(estat.f * 100)} %</span>
              </div>
              <div role="progressbar" aria-valuenow={Math.round(estat.f * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Pujada de la gravació" className="h-2 bg-studio-4">
                <div className="h-full bg-accent transition-all motion-reduce:transition-none" style={{ width: `${estat.f * 100}%` }} />
              </div>
            </div>
          )}
          {estat.fase === "error" && (
            <>
              <p className="text-[12px] text-studio-text-2">{estat.text}</p>
              <div className="flex justify-end gap-6">
                <BotoText onClick={onTanca}>Tanca</BotoText>
                <BotoText onClick={() => setEstat({ fase: "inici" })}>Torna-ho a provar</BotoText>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
