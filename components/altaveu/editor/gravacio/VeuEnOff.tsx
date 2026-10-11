"use client";

/**
 * Gravació de veu en off (docs/altaveu/v2-pla.md §11.1; v3 D10, paquet P4):
 * tria del micròfon i nivell d'entrada en directe (pic, avís de saturació) amb
 * guany d'entrada → compte enrere (0, 3 o 5 s) → la línia de temps es
 * reprodueix des del capçal (sense so, o amb so si s'escolta amb auriculars)
 * mentre es grava, amb l'ona en directe → en aturar, clip provisional
 * reproduïble a l'instant (blob local) que es puja per trossos com a recurs
 * GRAVACIO; quan el servidor el té, se substitueix el `recursId`.
 * Diverses PRESES al mateix punt: cada presa nova s'afegeix a
 * `ClipAudio.preses` del clip i es fa vigent; es pot triar la bona.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Mic, RotateCcw, Square, X } from "lucide-react";
import { afegeixPresa, insereixClip, substitueixRecursPreses, triaPresa } from "@/lib/altaveu/accions";
import type { RecursDetall } from "@/lib/altaveu/api";
import { nouId } from "@/lib/altaveu/base";
import { audioDeClipDefecte, trobaClip, type ClipAudio, type Edicio } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { formatTC } from "../format";
import { PREFIX_LOCAL } from "../useEdicio";
import { BotoIcona, BotoPrimari, BotoText, FOCUS, Interruptor, Lliscador, Segmentat, Seleccio } from "../ui";

type Estat = { fase: "inici" } | { fase: "compte"; n: number } | { fase: "gravant"; inici: number } | { fase: "revisio" } | { fase: "error"; text: string };

interface PresaSessio {
  /** id de la presa dins de `ClipAudio.preses` (o null per a la primera, abans de tenir-ne) */
  presaId: string | null;
  recursLocal: string;
  recursId: string | null;
  nom: string;
  durada: number;
  /** progrés de pujada 0..1, o −1 si ha fallat */
  pujada: number;
}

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

function substitueixRecurs(e: Edicio, de: string, a: string): Edicio {
  return {
    ...e,
    pistes: e.pistes.map((p) => ({ ...p, clips: p.clips.map((c) => ("recursId" in c && c.recursId === de ? { ...c, recursId: a } : c)) })) as Edicio["pistes"],
  };
}

export function VeuEnOff({ pistaId, onTanca }: { pistaId: string | null; onTanca: () => void }) {
  const { rep, ed, e, dades, projecte, afegeixRecurs, avisa, selecciona, mobil } = useEditor();
  const [estat, setEstat] = useState<Estat>({ fase: "inici" });
  const [auriculars, setAuriculars] = useState(false);
  const [compte, setCompte] = useState<"0" | "3" | "5">("3");
  const [guanyDb, setGuanyDb] = useState(0);
  const [dispositius, setDispositius] = useState<Array<{ id: string; nom: string }>>([]);
  const [dispositiu, setDispositiu] = useState("");
  const [nivell, setNivell] = useState({ pic: -Infinity, saturat: false });
  const [preses, setPreses] = useState<PresaSessio[]>([]);
  const [clipId, setClipId] = useState<string | null>(null);
  const [ara, setAra] = useState(0);
  const flux = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const trossos = useRef<Blob[]>([]);
  const ctxA = useRef<AudioContext | null>(null);
  const guany = useRef<GainNode | null>(null);
  const analitzador = useRef<AnalyserNode | null>(null);
  const desti = useRef<MediaStreamAudioDestinationNode | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  const t0 = useRef(rep.t);
  const pics = useRef<number[]>([]);
  const gravant = useRef(false);
  const saturacio = useRef(0);

  const tancaMicro = useCallback(() => {
    cancelAnimationFrame(raf.current);
    flux.current?.getTracks().forEach((t) => t.stop());
    flux.current = null;
    ctxA.current?.close().catch(() => undefined);
    ctxA.current = null;
    guany.current = null;
    analitzador.current = null;
    desti.current = null;
  }, []);
  const allibera = useCallback(() => {
    tancaMicro();
    rep.setSilenci(false);
  }, [rep, tancaMicro]);
  useEffect(() => () => allibera(), [allibera]);

  // Bucle de nivell (sempre que el micròfon és obert) i d'ona (mentre es grava)
  const bucle = useCallback(() => {
    const an = analitzador.current;
    if (an) {
      const dades8 = new Float32Array(an.fftSize);
      an.getFloatTimeDomainData(dades8);
      let mx = 0;
      for (let i = 0; i < dades8.length; i++) mx = Math.max(mx, Math.abs(dades8[i]));
      if (mx >= 0.98) saturacio.current = performance.now();
      setNivell({ pic: 20 * Math.log10(Math.max(1e-5, mx)), saturat: performance.now() - saturacio.current < 1500 });
      const cv = canvas.current;
      if (gravant.current && cv) {
        pics.current.push(Math.min(1, mx));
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
    }
    if (gravant.current) setAra(rep.t);
    raf.current = requestAnimationFrame(bucle);
  }, [rep]);

  /** Obre el micròfon (o el canvia) i el connecta al nivell i al guany */
  const obreMicro = useCallback(
    async (deviceId: string) => {
      tancaMicro();
      if (!navigator.mediaDevices?.getUserMedia) {
        setEstat({ fase: "error", text: "Aquest navegador no pot gravar àudio." });
        return false;
      }
      try {
        flux.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
      } catch {
        setEstat({ fase: "error", text: "No hi ha permís per fer servir el micròfon. Activa'l a la configuració del navegador i torna-ho a provar." });
        return false;
      }
      try {
        const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new C();
        ctxA.current = ctx;
        const g = ctx.createGain();
        g.gain.value = Math.pow(10, guanyDb / 20);
        const an = ctx.createAnalyser();
        an.fftSize = 1024;
        const d = ctx.createMediaStreamDestination();
        ctx.createMediaStreamSource(flux.current).connect(g);
        g.connect(an);
        g.connect(d);
        guany.current = g;
        analitzador.current = an;
        desti.current = d;
      } catch {
        /* sense nivell ni guany: es grava el flux original */
      }
      try {
        const ds = await navigator.mediaDevices.enumerateDevices();
        setDispositius(ds.filter((x) => x.kind === "audioinput").map((x, i) => ({ id: x.deviceId, nom: x.label || `Micròfon ${i + 1}` })));
      } catch {
        /* sense llista */
      }
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(bucle);
      return true;
    },
    [bucle, guanyDb, tancaMicro],
  );

  // Obre el micròfon en obrir el diàleg (nivell d'entrada abans de gravar)
  useEffect(() => {
    void obreMicro("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (guany.current && ctxA.current) guany.current.gain.setTargetAtTime(Math.pow(10, guanyDb / 20), ctxA.current.currentTime, 0.02);
  }, [guanyDb]);

  const comenca = async () => {
    const mime = tipusMime();
    if (!mime) {
      setEstat({ fase: "error", text: "Aquest navegador no pot gravar àudio." });
      return;
    }
    if (!flux.current && !(await obreMicro(dispositiu))) return;
    if (rep.estatActual.reproduint) rep.pausa();
    for (let n = Number(compte); n > 0; n--) {
      setEstat({ fase: "compte", n });
      await new Promise((r) => setTimeout(r, 1000));
    }
    trossos.current = [];
    const font = desti.current?.stream ?? flux.current!;
    const r = new MediaRecorder(font, { mimeType: mime });
    r.ondataavailable = (ev) => ev.data.size && trossos.current.push(ev.data);
    rec.current = r;
    r.start(250);
    rep.setSilenci(!auriculars);
    rep.seek(t0.current);
    rep.reprodueix();
    pics.current = [];
    gravant.current = true;
    setEstat({ fase: "gravant", inici: performance.now() });
  };

  const puja = async (blob: Blob, local: string, nom: string, url: string) => {
    const actualitza = (f: number, recursId?: string) => setPreses((ps) => ps.map((p) => (p.recursLocal === local ? { ...p, pujada: f, ...(recursId ? { recursId } : {}) } : p)));
    try {
      const recurs = await dades.pujaGravacio(blob, { nom, espaiSlug: projecte.ambit?.slug ?? null, projecteId: projecte.id }, (f) => actualitza(f));
      afegeixRecurs(recurs, url);
      ed.canvia("Gravació pujada", (x) => substitueixRecursPreses(substitueixRecurs(x, local, recurs.id), local, recurs.id));
      actualitza(1, recurs.id);
    } catch {
      actualitza(-1);
      avisa("Una presa no s'ha pogut pujar. No es desarà fins que es pugi.", "error");
    }
  };

  const atura = async () => {
    const r = rec.current;
    if (!r || estat.fase !== "gravant") return;
    const durada = Math.max(0.2, (performance.now() - estat.inici) / 1000);
    const fet = new Promise<void>((res) => (r.onstop = () => res()));
    r.stop();
    rep.pausa();
    gravant.current = false;
    rep.setSilenci(false);
    await fet;
    const blob = new Blob(trossos.current, { type: r.mimeType });
    const local = `${PREFIX_LOCAL}${nouId("g")}`;
    const url = URL.createObjectURL(blob);
    const sortida = Math.round(durada * 1000) / 1000;
    if (!clipId || !trobaClip(e, clipId)) {
      const n = e.pistes.reduce((s, p) => s + (p.tipus === "audio" ? p.clips.length : 0), 0) + 1;
      const nom = `Veu en off ${n}`;
      afegeixRecurs(recursLocal(local, durada, url, nom), url);
      const clip: ClipAudio = { id: nouId("c"), tipus: "audio", inici: t0.current, recursId: local, entrada: 0, sortida, velocitat: 1, audio: audioDeClipDefecte("veu"), nom: `${nom} · presa 1` };
      const veu = pistaId ?? e.pistes.find((p) => p.tipus === "audio" && p.rol === "veu")?.id ?? null;
      ed.canvia("Grava veu en off", (x) => insereixClip(x, clip, { pistaId: veu, t: t0.current }));
      selecciona([clip.id]);
      setClipId(clip.id);
      setPreses([{ presaId: null, recursLocal: local, recursId: null, nom: clip.nom!, durada, pujada: 0 }]);
      setEstat({ fase: "revisio" });
      void puja(blob, local, nom, url);
      return;
    }
    // Presa nova del mateix clip
    const base = (trobaClip(e, clipId)?.clip.nom ?? "Veu en off").replace(/ · presa \d+$/, "");
    const nom = `${base} · presa ${preses.length + 1}`;
    afegeixRecurs(recursLocal(local, durada, url, nom), url);
    let presaId: string | null = null;
    ed.canvia("Presa nova", (x) => {
      const out = afegeixPresa(x, clipId, { recursId: local, entrada: 0, sortida, nom });
      presaId = out.id;
      return out.e;
    });
    setPreses((ps) => [...ps, { presaId, recursLocal: local, recursId: null, nom, durada, pujada: 0 }]);
    setEstat({ fase: "revisio" });
    void puja(blob, local, nom, url);
  };

  const triaSessio = (p: PresaSessio) => {
    if (!clipId) return;
    const c = trobaClip(e, clipId)?.clip;
    if (!c || c.tipus !== "audio") return;
    const rid = p.recursId ?? p.recursLocal;
    const presa = c.preses?.find((x) => x.recursId === rid);
    if (presa) ed.canvia("Tria la presa", (x) => triaPresa(x, clipId, presa.id));
  };

  const clipActual = clipId ? trobaClip(e, clipId)?.clip : null;
  const vigent = clipActual && clipActual.tipus === "audio" ? clipActual.recursId : null;
  const pujant = preses.some((p) => p.pujada >= 0 && p.pujada < 1);
  const titol = estat.fase === "gravant" ? "Gravant" : estat.fase === "revisio" ? `Preses (${preses.length})` : "Veu en off";
  const picText = Number.isFinite(nivell.pic) ? nivell.pic.toFixed(1).replace("-", "−").replace(".", ",") : "−∞";
  const mesura = (
    <div className="flex items-center gap-8" title="Nivell d'entrada (pic, dBFS)">
      <div className="relative flex-1 h-6 bg-studio-0 rounded-[1px] overflow-hidden" role="meter" aria-label="Nivell d'entrada" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Number.isFinite(nivell.pic) ? Math.round(nivell.pic) : -60}>
        <div className={`absolute inset-y-0 left-0 ${nivell.pic > -3 ? "bg-danger" : nivell.pic > -12 ? "bg-trim" : "bg-[#7FA597]"}`} style={{ width: `${Math.max(0, Math.min(1, (nivell.pic + 60) / 60)) * 100}%` }} />
      </div>
      <span className={`w-[44px] text-right font-mono text-[11px] ${nivell.saturat ? "text-danger" : "text-studio-text-2"}`}>{nivell.saturat ? "satura" : picText}</span>
    </div>
  );
  return (
    <div role="dialog" aria-modal="true" aria-label="Veu en off" className={`fixed inset-0 z-[80] flex ${mobil ? "items-end" : "items-center justify-center"} bg-black/50`}>
      <div className={`${mobil ? "w-full rounded-t-[8px]" : "w-[380px] rounded-[6px]"} bg-studio-2 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)]`}>
        <div className="h-36 px-12 flex items-center gap-8 border-b border-studio-line">
          <h2 className="flex-1 text-[13px] font-semibold text-studio-text">{titol}</h2>
          {estat.fase !== "gravant" && estat.fase !== "compte" && (
            <BotoIcona
              icona={X}
              label={pujant ? "Tanca (les pujades continuen)" : "Tanca"}
              onClick={() => {
                allibera();
                onTanca();
              }}
            />
          )}
        </div>
        <div className="p-12 space-y-12" aria-live="polite">
          {(estat.fase === "inici" || estat.fase === "revisio") && (
            <>
              {estat.fase === "inici" && (
                <p className="text-[12px] text-studio-text-2">
                  Comença al capçal (<span className="font-mono">{formatTC(t0.current)}</span>) i reprodueix la línia de temps mentre graves.
                </p>
              )}
              {estat.fase === "revisio" && (
                <ul className="-mx-12">
                  {preses.map((p, i) => {
                    const actiu = vigent === (p.recursId ?? p.recursLocal) || vigent === p.recursLocal;
                    return (
                      <li key={p.recursLocal} className="h-28 px-12 grid grid-cols-[16px_minmax(0,1fr)_auto_auto] items-center gap-x-8">
                        {actiu ? <Check size={12} className="text-accent" aria-label="Presa vigent" /> : <span />}
                        <button type="button" onClick={() => triaSessio(p)} disabled={actiu} className={`truncate text-left text-[12px] ${actiu ? "text-studio-text" : "text-studio-text-2 hover:text-studio-text"} ${FOCUS}`} title="Fes-la vigent">
                          Presa {i + 1}
                        </button>
                        <span className="font-mono text-[11px] text-studio-text-3">{formatTC(p.durada)}</span>
                        <span className={`font-mono text-[11px] w-[40px] text-right ${p.pujada < 0 ? "text-danger" : "text-studio-text-3"}`}>{p.pujada < 0 ? "error" : p.pujada >= 1 ? "" : `${Math.round(p.pujada * 100)} %`}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {dispositius.length > 1 && (
                <label className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-x-8 text-[11px] text-studio-text-2">
                  Micròfon
                  <Seleccio
                    label="Micròfon"
                    valor={dispositiu}
                    opcions={[{ id: "", nom: "Per defecte" }, ...dispositius.filter((d) => d.id && d.id !== "default")]}
                    onChange={(v) => {
                      setDispositiu(v);
                      void obreMicro(v);
                    }}
                  />
                </label>
              )}
              <div className="space-y-4">
                <div className="text-[11px] text-studio-text-2">Nivell d&apos;entrada</div>
                {mesura}
                <Lliscador label="Guany d'entrada" valor={guanyDb} min={-12} max={12} pas={0.5} decimals={1} unitat="dB" onChange={setGuanyDb} />
              </div>
              <div className="flex items-center justify-between text-[12px] text-studio-text-2">
                Compte enrere
                <Segmentat
                  label="Compte enrere"
                  valor={compte}
                  opcions={[
                    { id: "0", nom: "0 s" },
                    { id: "3", nom: "3 s" },
                    { id: "5", nom: "5 s" },
                  ]}
                  onChange={setCompte}
                />
              </div>
              <label className="flex items-center justify-between text-[12px] text-studio-text-2">
                Escolta amb auriculars
                <Interruptor label="Escolta amb auriculars" actiu={auriculars} onChange={setAuriculars} />
              </label>
              <div className="flex justify-end gap-6">
                {estat.fase === "revisio" && (
                  <BotoText
                    onClick={() => {
                      allibera();
                      onTanca();
                    }}
                  >
                    Fet
                  </BotoText>
                )}
                <BotoPrimari onClick={comenca}>
                  {estat.fase === "revisio" ? <RotateCcw size={14} aria-hidden /> : <Mic size={14} aria-hidden />} {estat.fase === "revisio" ? "Una altra presa" : "Grava"}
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
              <canvas ref={canvas} width={356} height={48} className="w-full h-[48px] bg-studio-0 rounded-[4px]" aria-hidden />
              {mesura}
              <div className="flex justify-end">
                <button type="button" onClick={atura} className={`h-32 px-12 inline-flex items-center gap-6 rounded-[4px] bg-studio-4 hover:bg-studio-3 text-[12px] text-studio-text ${FOCUS}`}>
                  <Square size={12} className="fill-current text-danger" aria-hidden /> Atura
                </button>
              </div>
            </>
          )}
          {estat.fase === "error" && (
            <>
              <p className="text-[12px] text-studio-text-2">{estat.text}</p>
              <div className="flex justify-end gap-6">
                <BotoText onClick={onTanca}>Tanca</BotoText>
                <BotoText
                  onClick={() => {
                    setEstat({ fase: preses.length ? "revisio" : "inici" });
                    void obreMicro(dispositiu);
                  }}
                >
                  Torna-ho a provar
                </BotoText>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
