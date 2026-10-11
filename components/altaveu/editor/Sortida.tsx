"use client";

/**
 * Sortida: exportació per xarxa (presets), indicador de progrés a la barra
 * superior, fotograma de comprovació (render real del fotograma al capçal amb
 * lliscador de comparació) i previsualització exacta (render 360p).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import type { ExportResum, SortidaExport } from "@/lib/altaveu/api";
import { FORMAT_LIST, type FormatClip } from "@/lib/altaveu/base";
import { PRESETS_EXPORT, PRESET_EXPORT_IDS, avisosPreset, type PresetExportId } from "@/lib/altaveu/cataleg";
import { AltaveuApiError } from "./dades";
import { useEditor } from "./EditorContext";
import { formatDurada, formatTC } from "./format";
import { Avis, BotoIcona, BotoPrimari, BotoText, FOCUS } from "./ui";
import { AvisFotosensibilitatExport } from "./flux/Exportacions";

const ACTIU = (x: ExportResum) => x.estat === "PENDENT" || x.estat === "RENDERITZANT";

/** Exportacions del projecte amb sondeig cada 3 s mentre n'hi ha d'actives */
export function useExportacions() {
  const { dades, projecte } = useEditor();
  const [llista, setLlista] = useState<ExportResum[]>(projecte.darreraExportacio ? [projecte.darreraExportacio] : []);
  const timer = useRef<number | null>(null);
  const refresca = useCallback(async () => {
    try {
      const r = await dades.exportacions(projecte.id);
      setLlista(r.exportacions.filter((x) => x.tipus === "FINAL"));
      return r.exportacions;
    } catch {
      return null;
    }
  }, [dades, projecte.id]);
  useEffect(() => {
    let viu = true;
    const cicle = async () => {
      const r = await refresca();
      if (!viu) return;
      if (r?.some(ACTIU)) timer.current = window.setTimeout(cicle, 3000);
    };
    cicle();
    return () => {
      viu = false;
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [refresca]);
  const sondeja = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    const cicle = async () => {
      const r = await refresca();
      if (r?.some(ACTIU)) timer.current = window.setTimeout(cicle, 3000);
    };
    cicle();
  }, [refresca]);
  return { llista, sondeja };
}

/** «Exportant 62 %» + barra de 2 px (no canvia la forma del botó Exporta) */
export function IndicadorExport({ llista, onClick, compacte }: { llista: ExportResum[]; onClick: () => void; compacte?: boolean }) {
  const actives = llista.filter(ACTIU);
  if (!actives.length) return null;
  const pc = Math.round(actives.reduce((s, x) => s + x.progres, 0) / actives.length);
  const enCua = actives.every((x) => x.estat === "PENDENT");
  return (
    <button type="button" onClick={onClick} className={`flex flex-col items-end gap-2 ${FOCUS}`} aria-live="polite" title="Exportacions en curs">
      <span className="font-mono text-[11px] text-studio-text-2">{enCua ? "A la cua" : compacte ? `${pc} %` : `Exportant ${pc} %`}</span>
      <span role="progressbar" aria-valuenow={pc} aria-valuemin={0} aria-valuemax={100} aria-label="Progrés de l'exportació" className="block w-[64px] h-2 bg-studio-4">
        <span className="block h-full bg-accent transition-all motion-reduce:transition-none" style={{ width: `${pc}%` }} />
      </span>
    </button>
  );
}

function Dialeg({ titol, children, onTanca, ample = "w-[520px]" }: { titol: string; children: React.ReactNode; onTanca: () => void; ample?: string }) {
  const { mobil } = useEditor();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onTanca();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onTanca]);
  return (
    <div role="dialog" aria-modal="true" aria-label={titol} className={`fixed inset-0 z-[80] flex ${mobil ? "items-end" : "items-center justify-center"} bg-black/50`} onPointerDown={(e) => e.target === e.currentTarget && onTanca()}>
      <div className={`${mobil ? "w-full max-h-[85vh] rounded-t-[8px]" : `${ample} max-w-[calc(100vw-32px)] max-h-[85vh] rounded-[6px]`} flex flex-col bg-studio-2 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)]`}>
        <div className="h-36 px-12 flex items-center gap-8 border-b border-studio-line shrink-0">
          <h2 className="flex-1 text-[13px] font-semibold text-studio-text">{titol}</h2>
          <BotoIcona icona={X} label="Tanca" onClick={onTanca} />
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

function presetsPer(f: FormatClip): PresetExportId[] {
  return PRESET_EXPORT_IDS.filter((id) => PRESETS_EXPORT[id].formatsAdmesos.includes(f));
}

export function DialegExporta({ onTanca, exportacions }: { onTanca: () => void; exportacions: ReturnType<typeof useExportacions> }) {
  const { e, ed, dades, projecte, rep, avisa, dialegs } = useEditor();
  const durada = rep.durada;
  const formats = FORMAT_LIST.filter((f) => e.formats.includes(f));
  const [tries, setTries] = useState<SortidaExport[]>(() => formats.map((f) => ({ format: f, preset: PRESETS_EXPORT[presetsPer(f)[0] ?? "web"].id })));
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exporta = async () => {
    setEnviant(true);
    setError(null);
    try {
      const revisio = await ed.desaAra();
      const r = await dades.exporta(projecte.id, { revisio, sortides: tries });
      exportacions.sondeja();
      if (r.enEspera?.length) avisa("S'exportarà quan els mitjans estiguin a punt");
      else avisa("Exportació a la cua");
    } catch (err) {
      setError(err instanceof AltaveuApiError && err.status === 409 ? "Algú altre ha desat canvis. Recarrega abans d'exportar." : err instanceof Error ? err.message : "No s'ha pogut exportar");
    } finally {
      setEnviant(false);
    }
  };
  return (
    <Dialeg titol="Exporta" onTanca={onTanca}>
      <div className="p-12 space-y-8">
        {formats.map((f) => {
          const tria = tries.find((t) => t.format === f);
          const avisos = tria ? avisosPreset(tria.preset, f, durada) : [];
          return (
            <div key={f} className="grid grid-cols-[20px_48px_minmax(0,1fr)] items-start gap-x-8">
              <input
                type="checkbox"
                aria-label={`Exporta en ${f}`}
                className="mt-6 accent-accent"
                checked={!!tria}
                onChange={(ev) => setTries((t) => (ev.target.checked ? [...t, { format: f, preset: presetsPer(f)[0] ?? "web" }] : t.filter((x) => x.format !== f)))}
              />
              <span className="font-mono text-[12px] text-studio-text pt-4">{f}</span>
              <div className="space-y-4 min-w-0">
                <select
                  aria-label={`Destí ${f}`}
                  disabled={!tria}
                  value={tria?.preset ?? ""}
                  onChange={(ev) => setTries((t) => t.map((x) => (x.format === f ? { ...x, preset: ev.target.value as PresetExportId } : x)))}
                  className={`w-full h-24 px-6 text-[12px] bg-studio-3 text-studio-text border border-studio-line-strong rounded-[4px] disabled:opacity-40 ${FOCUS}`}
                >
                  {presetsPer(f).map((id) => (
                    <option key={id} value={id}>
                      {PRESETS_EXPORT[id].nom}
                    </option>
                  ))}
                </select>
                {tria && avisos.map((a) => <Avis key={a}>{a}</Avis>)}
              </div>
            </div>
          );
        })}
        {error && <Avis error>{error}</Avis>}
        {/* v3 (P6): per lots (F10) i exportacions especials (F11, F12) */}
        <div className="flex flex-wrap gap-8 pt-4">
          <BotoText onClick={() => dialegs.obre("p6.lots")}>Per lots…</BotoText>
          <BotoText onClick={() => dialegs.obre("p6.especials")}>Fotograma, GIF, clip mut o EDL…</BotoText>
        </div>
      </div>
      {/* v3 (P6): avís de fotosensibilitat (transicions o efectes amb flaixos) */}
      <AvisFotosensibilitatExport />
      {exportacions.llista.length > 0 && (
        <div className="border-t border-studio-line">
          <h3 className="px-12 pt-8 pb-4 text-[11px] font-semibold text-studio-text-2">Exportacions</h3>
          <ul>
            {exportacions.llista.slice(0, 6).map((x) => (
              <li key={x.id} className="h-32 px-12 flex items-center gap-8 text-[12px]">
                <span className="font-mono text-studio-text w-[40px]">{x.format}</span>
                <span className="flex-1 truncate text-studio-text-2">{PRESETS_EXPORT[x.preset]?.nom ?? x.preset}</span>
                {ACTIU(x) ? (
                  <span className="font-mono text-[11px] text-studio-text-2">{x.estat === "PENDENT" ? "A la cua" : `${x.progres} %`}</span>
                ) : x.estat === "ERROR" ? (
                  <span className="text-[11px] text-danger truncate max-w-[160px]" title={x.error ?? undefined}>
                    Error
                  </span>
                ) : x.estat === "COMPLETAT" && x.descarregaUrl ? (
                  <a href={x.descarregaUrl} className={`inline-flex items-center gap-4 text-accent hover:underline ${FOCUS}`}>
                    <Download size={12} aria-hidden /> {x.durada != null ? formatDurada(x.durada) : "Descarrega"}
                    {x.desactualitzada ? <span className="text-studio-text-3"> · modificat</span> : null}
                  </a>
                ) : (
                  <span className="text-[11px] text-studio-text-3">{x.estat === "CANCELLAT" ? "Cancel·lat" : ""}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="h-[52px] px-12 flex items-center justify-end gap-8 border-t border-studio-line">
        <span className="flex-1 font-mono text-[11px] text-studio-text-3">{formatDurada(durada)}</span>
        <BotoText onClick={onTanca}>Tanca</BotoText>
        <BotoPrimari disabled={!tries.length || enviant} onClick={exporta}>
          {enviant ? "Enviant…" : "Exporta"}
        </BotoPrimari>
      </div>
    </Dialeg>
  );
}

/** Fotograma de comprovació: render del servidor vs previsualització, amb lliscador */
export function DialegComprovacio({ onTanca }: { onTanca: () => void }) {
  const { ed, dades, projecte, rep, format } = useEditor();
  const [srv, setSrv] = useState<string | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [div, setDiv] = useState(50);
  const t = useRef(rep.t).current;
  const carrega = useCallback(async () => {
    setError(null);
    setSrv(null);
    const cv = document.querySelector<HTMLCanvasElement>('canvas[aria-label="Previsualització"]');
    try {
      setLocal(cv?.toDataURL("image/png") ?? null);
    } catch {
      setLocal(null);
    }
    try {
      const revisio = await ed.desaAra();
      const blob = await dades.fotograma(projecte.id, { revisio, format, t });
      setSrv(URL.createObjectURL(blob));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut obtenir el fotograma");
    }
  }, [ed, dades, projecte.id, format, t]);
  useEffect(() => {
    carrega();
  }, [carrega]);
  const [a, b] = format.split(":").map(Number);
  return (
    <Dialeg titol={`Comprovació · ${formatTC(t)}`} onTanca={onTanca} ample="w-[640px]">
      <div className="p-12">
        {error ? (
          <div className="space-y-8">
            <Avis error>{error}</Avis>
            <BotoText onClick={carrega}>Torna-ho a provar</BotoText>
          </div>
        ) : (
          <>
            <div className="relative mx-auto bg-studio-0 overflow-hidden" style={{ aspectRatio: `${a} / ${b}`, maxHeight: "60vh" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- blob/dataURL local */}
              {local && <img src={local} alt="Previsualització" className="absolute inset-0 w-full h-full object-contain" />}
              {srv ? (
                // eslint-disable-next-line @next/next/no-img-element -- blob del servidor
                <img src={srv} alt="Render" className="absolute inset-0 w-full h-full object-contain" style={{ clipPath: `inset(0 0 0 ${div}%)` }} />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center font-mono text-[11px] text-studio-text-2 motion-safe:animate-pulse">Renderitzant…</div>
              )}
              <span className="absolute top-0 bottom-0 w-1 bg-white/70" style={{ left: `${div}%` }} aria-hidden />
            </div>
            <div className="mt-8 flex items-center gap-8 text-[11px] text-studio-text-3">
              <span>Previsualització</span>
              <input type="range" min={0} max={100} value={div} onChange={(ev) => setDiv(Number(ev.target.value))} aria-label="Comparació" className="flex-1 h-16 accent-accent" />
              <span>Exportació</span>
            </div>
          </>
        )}
      </div>
    </Dialeg>
  );
}

/** Previsualització exacta (render 360p del format actiu) */
export function DialegExacta({ onTanca }: { onTanca: () => void }) {
  const { ed, dades, projecte, format } = useEditor();
  const [ex, setEx] = useState<ExportResum | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const demana = useCallback(async () => {
    setError(null);
    try {
      const revisio = await ed.desaAra();
      const r = await dades.previsualitzacio(projecte.id, { revisio, format });
      setEx(r.exportacio);
      const cicle = async () => {
        const l = await dades.exportacions(projecte.id).catch(() => null);
        const x = l?.exportacions.find((y) => y.id === r.exportacio.id);
        if (x) setEx(x);
        if (!x || ACTIU(x)) timer.current = window.setTimeout(cicle, 2000);
      };
      timer.current = window.setTimeout(cicle, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut generar");
    }
  }, [ed, dades, projecte.id, format]);
  useEffect(() => {
    demana();
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [demana]);
  return (
    <Dialeg titol={`Previsualització exacta · ${format}`} onTanca={onTanca} ample="w-[560px]">
      <div className="p-12 space-y-8" aria-live="polite">
        {error && (
          <>
            <Avis error>{error}</Avis>
            <BotoText onClick={demana}>Torna-ho a provar</BotoText>
          </>
        )}
        {ex && ACTIU(ex) && (
          <div>
            <div className="flex justify-between font-mono text-[11px] text-studio-text-2 mb-4">
              <span>{ex.estat === "PENDENT" ? "A la cua" : "Renderitzant"}</span>
              <span>{ex.progres} %</span>
            </div>
            <div role="progressbar" aria-valuenow={ex.progres} aria-valuemin={0} aria-valuemax={100} aria-label="Progrés" className="h-2 bg-studio-4">
              <div className="h-full bg-accent transition-all motion-reduce:transition-none" style={{ width: `${ex.progres}%` }} />
            </div>
          </div>
        )}
        {ex?.estat === "COMPLETAT" && ex.url && <video src={ex.url} controls autoPlay className="w-full max-h-[60vh] bg-black" />}
        {ex?.estat === "ERROR" && <Avis error>{ex.error ?? "El render ha fallat"}</Avis>}
      </div>
    </Dialeg>
  );
}

export { Dialeg };
