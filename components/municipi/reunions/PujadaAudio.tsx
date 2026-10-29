"use client";

/**
 * Pujada de l'àudio de la reunió per parts (8 MB), amb progrés, velocitat i
 * temps restant, diversos fitxers en ordre (p. ex. la gravació tallada en dos)
 * i la confirmació de consentiment obligatòria.
 *
 *   POST {api}/audio/pujades {nom, mida, mime}       → {pujadaId, midaPart, parts}
 *   PUT  {api}/audio/pujades/{pid}?index=n  (binari) → cada part (3 reintents)
 *   POST {api}/audio/pujades/{pid}/completar {consentiment:true}
 *   DELETE {api}/audio/pujades/{pid}                  → en cancel·lar
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, FileAudio, Loader2, RotateCcw, ShieldCheck, Upload, X } from "lucide-react";
import { ActionButton, IconButton } from "@/components/municipi/tauler/ui";
import { BarraProgres } from "@/components/municipi/plens/ui";
import { AUDIO_ACCEPT, MIDA_PART_AUDIO, esExtensioAudio } from "@/lib/municipi-reunions";
import { errorText, reunioFetch, useApiReunio } from "./useReunions";

type EstatFitxer = "cua" | "pujant" | "completant" | "fet" | "error";

interface FitxerPujada {
  clau: string;
  file: File;
  estat: EstatFitxer;
  enviats: number;
  error?: string;
}

function mida(b: number): string {
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} kB`;
  if (b < 1024 ** 3) return `${(b / 1024 / 1024).toLocaleString("ca-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
  return `${(b / 1024 ** 3).toLocaleString("ca-ES", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} GB`;
}

function restant(s: number): string {
  if (!isFinite(s) || s <= 0) return "";
  if (s < 60) return `queden uns ${Math.max(1, Math.round(s))} s`;
  if (s < 3600) return `queden uns ${Math.round(s / 60)} min`;
  return `queden unes ${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
}

class Cancellat extends Error {}

/** PUT d'una part amb XHR (per tenir el progrés de la pujada). */
function enviaPart(url: string, cos: Blob, onProgres: (n: number) => void, xhrRef: React.MutableRefObject<XMLHttpRequest | null>): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => onProgres(e.loaded);
    xhr.onload = () => {
      xhrRef.current = null;
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let msg = `Error ${xhr.status}`;
      try {
        msg = (JSON.parse(xhr.responseText) as { error?: string }).error || msg;
      } catch {
        /* sense JSON */
      }
      reject(Object.assign(new Error(msg), { status: xhr.status }));
    };
    xhr.onerror = () => {
      xhrRef.current = null;
      reject(Object.assign(new Error("S'ha tallat la connexió"), { status: 0 }));
    };
    xhr.onabort = () => {
      xhrRef.current = null;
      reject(new Cancellat("Cancel·lada"));
    };
    xhr.send(cos);
  });
}

export function PujadaAudio({
  reunioId,
  onCompletat,
  jaHiHaAudio = false,
  compacte = false,
}: {
  reunioId: string;
  /** Tots els fitxers s'han pujat (el pare refresca i proposa transcriure) */
  onCompletat: (n: number) => void;
  /** Ja hi ha fitxers: els nous s'afegeixen al final */
  jaHiHaAudio?: boolean;
  compacte?: boolean;
}) {
  const api = useApiReunio(reunioId);
  const [fitxers, setFitxers] = useState<FitxerPujada[]>([]);
  const [consentiment, setConsentiment] = useState(false);
  const [pujant, setPujant] = useState(false);
  const [sobre, setSobre] = useState(false);
  const [avisLlegible, setAvisLlegible] = useState("");
  const [velocitat, setVelocitat] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const cancellar = useRef(false);
  const pujadaActual = useRef<string | null>(null);
  const darrerAvis = useRef(-1);

  // Tancar la pestanya talla la pujada: avisa'n
  useEffect(() => {
    if (!pujant) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [pujant]);

  const afegeix = (llista: File[]) => {
    const nous: FitxerPujada[] = llista.map((f) => ({
      clau: `${f.name}-${f.size}-${f.lastModified}-${Math.random().toString(36).slice(2, 6)}`,
      file: f,
      estat: esExtensioAudio(f.name) || f.type.startsWith("audio/") || f.type.startsWith("video/") ? "cua" : "error",
      enviats: 0,
      error: esExtensioAudio(f.name) || f.type.startsWith("audio/") || f.type.startsWith("video/") ? undefined : "Format no admès: tria un fitxer d'àudio (MP3, M4A, WAV, OGG, FLAC…) o de vídeo",
    }));
    setFitxers((fs) => [...fs, ...nous]);
  };

  const actualitza = (clau: string, c: Partial<FitxerPujada>) => setFitxers((fs) => fs.map((f) => (f.clau === clau ? { ...f, ...c } : f)));

  const pujaUn = useCallback(
    async (f: FitxerPujada, totalBytes: number, abansBytes: number) => {
      actualitza(f.clau, { estat: "pujant", enviats: 0, error: undefined });
      const ini = await reunioFetch<{ pujadaId: string; midaPart: number; parts: number }>(`${api}/audio/pujades`, {
        method: "POST",
        body: JSON.stringify({ nom: f.file.name, mida: f.file.size, mime: f.file.type || null }),
      });
      pujadaActual.current = ini.pujadaId;
      const midaPart = ini.midaPart || MIDA_PART_AUDIO;
      const t0 = Date.now();
      for (let i = 0; i < ini.parts; i++) {
        if (cancellar.current) throw new Cancellat("Cancel·lada");
        const inici = i * midaPart;
        const tros = f.file.slice(inici, Math.min(f.file.size, inici + midaPart));
        let intent = 0;
        for (;;) {
          try {
            await enviaPart(
              `${api}/audio/pujades/${encodeURIComponent(ini.pujadaId)}?index=${i}`,
              tros,
              (n) => {
                const enviats = inici + n;
                actualitza(f.clau, { enviats });
                const seg = (Date.now() - t0) / 1000;
                if (seg > 1) setVelocitat(enviats / seg);
                const pct = Math.floor(((abansBytes + enviats) / totalBytes) * 10);
                if (pct !== darrerAvis.current) {
                  darrerAvis.current = pct;
                  setAvisLlegible(`${pct * 10} % pujat`);
                }
              },
              xhrRef
            );
            break;
          } catch (e) {
            if (e instanceof Cancellat) throw e;
            const status = (e as { status?: number }).status ?? 0;
            // Errors de xarxa o del servidor: es reintenta la part (3 vegades)
            if (++intent >= 3 || (status >= 400 && status < 500 && status !== 408 && status !== 429)) throw e;
            await new Promise((res) => window.setTimeout(res, 1000 * intent));
          }
        }
        actualitza(f.clau, { enviats: Math.min(f.file.size, inici + tros.size) });
      }
      actualitza(f.clau, { estat: "completant", enviats: f.file.size });
      await reunioFetch(`${api}/audio/pujades/${encodeURIComponent(ini.pujadaId)}/completar`, { method: "POST", body: JSON.stringify({ consentiment: true }) });
      pujadaActual.current = null;
      actualitza(f.clau, { estat: "fet" });
    },
    [api]
  );

  const comenca = async () => {
    if (!consentiment) return;
    const pendents = fitxers.filter((f) => f.estat === "cua" || (f.estat === "error" && esExtensioAudio(f.file.name)));
    if (!pendents.length) return;
    cancellar.current = false;
    darrerAvis.current = -1;
    setPujant(true);
    const total = pendents.reduce((s, f) => s + f.file.size, 0);
    let abans = 0;
    let fets = 0;
    for (const f of pendents) {
      try {
        await pujaUn(f, total, abans);
        fets++;
      } catch (e) {
        if (pujadaActual.current) {
          const pid = pujadaActual.current;
          pujadaActual.current = null;
          void fetch(`${api}/audio/pujades/${encodeURIComponent(pid)}`, { method: "DELETE" }).catch(() => null);
        }
        actualitza(f.clau, { estat: e instanceof Cancellat ? "cua" : "error", enviats: 0, error: e instanceof Cancellat ? undefined : errorText(e) });
        // Una cancel·lació o un error aturen la resta: l'ordre dels fitxers importa
        break;
      }
      abans += f.file.size;
    }
    setPujant(false);
    setVelocitat(0);
    if (fets === pendents.length) {
      setAvisLlegible("Àudio pujat.");
      setFitxers([]);
      onCompletat(fets);
    }
  };

  const cancella = () => {
    cancellar.current = true;
    xhrRef.current?.abort();
  };

  const mou = (i: number, d: -1 | 1) =>
    setFitxers((fs) => {
      const j = i + d;
      if (j < 0 || j >= fs.length) return fs;
      const n = [...fs];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const totals = fitxers.reduce((s, f) => s + f.file.size, 0);
  const enviats = fitxers.reduce((s, f) => s + (f.estat === "fet" ? f.file.size : f.enviats), 0);
  const pct = totals ? (enviats / totals) * 100 : 0;
  const potComencar = consentiment && !pujant && fitxers.some((f) => f.estat === "cua" || (f.estat === "error" && esExtensioAudio(f.file.name)));
  const hiHaError = fitxers.some((f) => f.estat === "error" && esExtensioAudio(f.file.name));

  return (
    <div className="space-y-12">
      {!pujant && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setSobre(true);
          }}
          onDragLeave={() => setSobre(false)}
          onDrop={(e) => {
            e.preventDefault();
            setSobre(false);
            if (e.dataTransfer.files.length) afegeix(Array.from(e.dataTransfer.files));
          }}
          className={`flex flex-col items-center justify-center gap-8 rounded-card border-2 border-dashed px-16 text-center transition-colors motion-reduce:transition-none ${
            compacte ? "py-14" : "py-24"
          } ${sobre ? "border-brand bg-brand-light/60" : "border-slate-300 bg-background/60"}`}
        >
          <Upload size={compacte ? 18 : 22} className="text-text-tertiary" aria-hidden />
          <div>
            <p className="text-[13px] font-semibold text-text-primary">{jaHiHaAudio ? "Afegeix-hi un altre fitxer d'àudio" : "Arrossega-hi l'àudio de la reunió o tria un fitxer"}</p>
            <p className="text-[11px] text-text-secondary mt-2">MP3, M4A, WAV, OGG, OPUS, FLAC, AAC o vídeo (MP4, MOV, WEBM) · si la gravació va en diversos fitxers, puja&apos;ls en ordre</p>
          </div>
          <ActionButton variant="secondary" onClick={() => input.current?.click()} className="h-[44px] sm:h-[34px]">
            <FileAudio size={14} aria-hidden /> Tria un fitxer
          </ActionButton>
          <input
            ref={input}
            type="file"
            multiple
            accept={AUDIO_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              if (e.target.files?.length) afegeix(Array.from(e.target.files));
              e.target.value = "";
            }}
          />
        </div>
      )}

      {fitxers.length > 0 && (
        <ol className="space-y-6" aria-label="Fitxers d'àudio per pujar">
          {fitxers.map((f, i) => {
            const p = f.file.size ? (f.enviats / f.file.size) * 100 : 0;
            return (
              <li
                key={f.clau}
                className={`rounded-small border px-10 py-8 ${f.estat === "error" ? "border-red-200 bg-red-50" : f.estat === "fet" ? "border-emerald-200 bg-emerald-50" : "border-border bg-surface"}`}
              >
                <div className="flex items-center gap-8">
                  <span className="w-[18px] text-[11px] font-bold text-text-tertiary tabular-nums text-right shrink-0" aria-hidden>
                    {i + 1}
                  </span>
                  {f.estat === "pujant" || f.estat === "completant" ? (
                    <Loader2 size={14} className="text-brand animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
                  ) : f.estat === "fet" ? (
                    <CheckCircle2 size={14} className="text-emerald-600 shrink-0" aria-hidden />
                  ) : f.estat === "error" ? (
                    <AlertTriangle size={14} className="text-red-600 shrink-0" aria-hidden />
                  ) : (
                    <FileAudio size={14} className="text-text-tertiary shrink-0" aria-hidden />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-text-primary truncate">{f.file.name}</p>
                    <p className={`text-[11px] ${f.estat === "error" ? "text-red-800" : "text-text-secondary"}`}>
                      {f.estat === "error"
                        ? f.error
                        : f.estat === "pujant"
                          ? `${Math.floor(p)} % · ${mida(f.enviats)} de ${mida(f.file.size)}`
                          : f.estat === "completant"
                            ? "Comprovant l'àudio…"
                            : f.estat === "fet"
                              ? "Pujat"
                              : mida(f.file.size)}
                    </p>
                  </div>
                  {!pujant && f.estat !== "fet" && (
                    <span className="flex items-center shrink-0">
                      {fitxers.length > 1 && (
                        <>
                          <IconButton label={`Puja ${f.file.name} a la llista`} size={32} onClick={() => mou(i, -1)} disabled={i === 0}>
                            <ArrowUp size={13} />
                          </IconButton>
                          <IconButton label={`Baixa ${f.file.name} a la llista`} size={32} onClick={() => mou(i, 1)} disabled={i === fitxers.length - 1}>
                            <ArrowDown size={13} />
                          </IconButton>
                        </>
                      )}
                      <IconButton label={`Treu ${f.file.name}`} tone="danger" size={32} onClick={() => setFitxers((fs) => fs.filter((x) => x.clau !== f.clau))}>
                        <X size={14} />
                      </IconButton>
                    </span>
                  )}
                </div>
                {f.estat === "pujant" && <BarraProgres value={p} label={`Pujada de ${f.file.name}`} height={4} className="mt-6" />}
              </li>
            );
          })}
        </ol>
      )}

      {pujant && (
        <div className="rounded-card border border-brand/20 bg-brand-light/50 px-14 py-12 space-y-8">
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
            <Loader2 size={15} className="text-brand animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
            <p className="flex-1 min-w-[180px] text-[13px] font-semibold text-text-primary">Pujant l&apos;àudio</p>
            <span className="text-[12px] font-semibold tabular-nums text-text-primary">{Math.floor(pct)} %</span>
            <ActionButton variant="ghost" size="sm" onClick={cancella}>
              Cancel·la
            </ActionButton>
          </div>
          <BarraProgres value={pct} label="Pujada de l'àudio" height={8} />
          <p className="text-[11px] text-text-secondary tabular-nums">
            {mida(enviats)} de {mida(totals)}
            {velocitat > 0 ? ` · ${mida(velocitat)}/s · ${restant((totals - enviats) / velocitat)}` : ""} · No tanquis aquesta pestanya fins que acabi.
          </p>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {avisLlegible}
      </p>

      {fitxers.length > 0 && !pujant && (
        <div className="space-y-10">
          <label className="flex items-start gap-8 rounded-small border border-border bg-background/60 px-10 py-8 cursor-pointer">
            <input
              type="checkbox"
              checked={consentiment}
              onChange={(e) => setConsentiment(e.target.checked)}
              className="mt-2 w-[16px] h-[16px] shrink-0 accent-[#0f4c81]"
            />
            <span className="text-[12px] text-text-primary leading-snug">
              <ShieldCheck size={12} className="inline -mt-2 mr-4 text-text-tertiary" aria-hidden />
              Confirmo que les persones assistents saben que la reunió s&apos;enregistra i per a què.
            </span>
          </label>
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-8">
            {!consentiment && <p className="text-[11px] text-text-secondary sm:mr-auto">Cal la confirmació per poder pujar l&apos;àudio.</p>}
            <ActionButton onClick={comenca} disabled={!potComencar}>
              {hiHaError ? <RotateCcw size={14} aria-hidden /> : <Upload size={14} aria-hidden />}
              {hiHaError ? "Torna-ho a provar" : fitxers.length > 1 ? `Puja els ${fitxers.length} fitxers` : "Puja l'àudio"}
            </ActionButton>
          </div>
        </div>
      )}
    </div>
  );
}
