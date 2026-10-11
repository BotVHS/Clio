"use client";

/**
 * Altaveu v3 (P6) — exportacions de flux de treball:
 *   F10 DialegLots: tots els formats (amb el preset recomanat de cada un) i,
 *       opcionalment, altres projectes, en un lot (VideoExport.lotId);
 *   F11/F12 DialegExportacioEspecial: fotograma PNG a resolució completa, GIF
 *       (paleta optimitzada, ≤ 15 s), clip MP4 mut (≤ 120 s) del bucle o del
 *       capçal, i EDL CMX3600 / FCPXML per obrir el projecte en un altre editor;
 *   AvisFotosensibilitatExport: avís en exportar si hi ha efectes o transicions
 *       amb risc de flaixos (Sortida.tsx el mostra al diàleg d'exportació).
 */

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import type { LlistaProjectesResponse, ProjecteResum } from "@/lib/altaveu/api";
import { FORMAT_LIST, type FormatClip } from "@/lib/altaveu/base";
import { PRESETS_EXPORT, PRESET_EXPORT_IDS, type PresetExportId } from "@/lib/altaveu/cataleg";
import { avisosFotosensibilitat } from "@/lib/altaveu/biblioteca/fotosensibilitat";
import { trobaClip, type Edicio } from "@/lib/altaveu/edicio";
import { fiClip } from "@/lib/altaveu/temps";
import { altaveuFetch } from "../../useAltaveu";
import { useEditor } from "../EditorContext";
import { formatTC } from "../format";
import { BotoPrimari, BotoText, FOCUS, Segmentat } from "../ui";
import { Dialeg } from "./Dialeg";

const presetPer = (f: FormatClip): PresetExportId => PRESET_EXPORT_IDS.find((id) => PRESETS_EXPORT[id].formatsAdmesos.includes(f)) ?? "web";

export function AvisFotosensibilitatExport() {
  const { e, rep } = useEditor();
  const avisos = useMemo(() => avisosFotosensibilitat(e), [e]);
  if (!avisos.length) return null;
  const alts = avisos.filter((a) => a.risc === "alt");
  return (
    <div role="alert" className={`mx-12 mt-8 p-8 rounded-[4px] text-[12px] ${alts.length ? "bg-danger/15 text-studio-text" : "bg-warn/15 text-studio-text-2"}`}>
      <p className="flex items-start gap-6">
        <AlertTriangle size={14} className={`shrink-0 mt-1 ${alts.length ? "text-danger" : "text-warn"}`} aria-hidden />
        <span>
          {alts.length
            ? "Aquest vídeo té flaixos ràpids que poden afectar persones amb epilèpsia fotosensible. Valora treure'ls o avisar-ne al principi."
            : "Aquest vídeo té algun flaix (transicions o efectes de llum)."}
        </span>
      </p>
      <ul className="mt-4 pl-20 space-y-1 text-[11px]">
        {avisos.slice(0, 6).map((a) => (
          <li key={`${a.on}:${a.id}:${a.ref}`}>
            <button type="button" onClick={() => rep.seek(a.t)} className={`underline-offset-2 hover:underline ${FOCUS}`}>
              {formatTC(a.t, 1)}
            </button>{" "}
            · {a.nom} {a.risc === "alt" ? "(risc alt)" : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DialegLots({ onTanca }: { onTanca: () => void }) {
  const { e, ed, projecte, avisa } = useEditor();
  const [formats, setFormats] = useState<FormatClip[]>(() => [...FORMAT_LIST]);
  const [altres, setAltres] = useState<ProjecteResum[] | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [enviant, setEnviant] = useState(false);
  const [resultat, setResultat] = useState<{ n: number; omesos: Array<{ id: string; motiu: string }> } | null>(null);

  useEffect(() => {
    altaveuFetch<LlistaProjectesResponse>(`/api/altaveu/projectes?limit=100${q ? `&q=${encodeURIComponent(q)}` : ""}`)
      .then((r) => setAltres(r.projectes.filter((p) => p.id !== projecte.id && p.rol !== "LECTOR")))
      .catch(() => setAltres([]));
  }, [q, projecte.id]);

  const sortides = formats.map((f) => ({ format: f, preset: presetPer(f) }));
  const exporta = async () => {
    setEnviant(true);
    try {
      await ed.desaAra();
      const r = await altaveuFetch<{ lotId: string | null; exportacions: string[]; omesos: Array<{ id: string; motiu: string }> }>("/api/altaveu/exportacions/lot", {
        method: "POST",
        body: JSON.stringify({ projectes: [{ id: projecte.id }, ...Array.from(sel).map((id) => ({ id }))], sortides }),
      });
      setResultat({ n: r.exportacions.length, omesos: r.omesos });
      avisa(`${r.exportacions.length} exportacions a la cua`);
    } catch (err) {
      avisa(err instanceof Error ? err.message : "No s'ha pogut exportar el lot", "error");
    } finally {
      setEnviant(false);
    }
  };

  return (
    <Dialeg
      titol="Exporta per lots"
      onTanca={onTanca}
      ample="w-[560px]"
      peu={
        <>
          <BotoText onClick={onTanca}>Tanca</BotoText>
          <BotoPrimari onClick={exporta} disabled={enviant || !formats.length}>
            Exporta {formats.length * (1 + sel.size)} {formats.length * (1 + sel.size) === 1 ? "vídeo" : "vídeos"}
          </BotoPrimari>
        </>
      }
    >
      <div className="p-12 space-y-12 text-[12px]">
        <fieldset>
          <legend className="text-[11px] font-semibold text-studio-text-2 pb-4">Formats (amb el preset recomanat)</legend>
          <div className="flex flex-wrap gap-8">
            {FORMAT_LIST.map((f) => (
              <label key={f} className="flex items-center gap-4 text-studio-text">
                <input type="checkbox" checked={formats.includes(f)} onChange={(ev) => setFormats((xs) => (ev.target.checked ? [...xs, f] : xs.filter((x) => x !== f)))} />
                {f} · {PRESETS_EXPORT[presetPer(f)].nom}
                {!e.formats.includes(f) && <span className="text-[10px] text-studio-text-3">(enquadrament automàtic)</span>}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-[11px] font-semibold text-studio-text-2 pb-4">Altres projectes (opcional)</legend>
          <input value={q} onChange={(ev) => setQ(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} placeholder="Cerca projectes…" aria-label="Cerca projectes" className={`w-full h-28 px-8 mb-6 rounded-[4px] bg-studio-0 border border-studio-line-strong text-studio-text ${FOCUS}`} />
          <ul className="max-h-[200px] overflow-y-auto space-y-2">
            {altres?.map((p) => (
              <li key={p.id}>
                <label className="flex items-center gap-6 text-studio-text">
                  <input type="checkbox" checked={sel.has(p.id)} onChange={(ev) => setSel((s) => { const n = new Set(s); if (ev.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                  <span className="flex-1 truncate">{p.titol || "Sense títol"}</span>
                  <span className="text-[10px] text-studio-text-3">{p.formatPrincipal}</span>
                </label>
              </li>
            ))}
            {altres && !altres.length && <li className="text-studio-text-3">Cap altre projecte editable.</li>}
          </ul>
        </fieldset>
        {resultat && (
          <div role="status" className="p-8 rounded-[4px] bg-studio-3 text-studio-text-2">
            {resultat.n} exportacions a la cua (es poden seguir a la cua d&apos;exportacions).
            {resultat.omesos.length > 0 && (
              <ul className="mt-4 text-[11px]">
                {resultat.omesos.map((o) => (
                  <li key={o.id}>
                    {altres?.find((p) => p.id === o.id)?.titol ?? "Aquest projecte"}: {o.motiu}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Dialeg>
  );
}

type TipusEspecial = "png" | "gif" | "mp4-mut" | "edl" | "fcpxml";

/** Rang de temps dels clips seleccionats (o null) */
export function rangSeleccio(e: Edicio, ids: string[]): { de: number; a: number } | null {
  let de = Infinity;
  let a = -Infinity;
  for (const id of ids) {
    const c = trobaClip(e, id)?.clip;
    if (!c) continue;
    de = Math.min(de, c.inici);
    a = Math.max(a, fiClip(c));
  }
  return Number.isFinite(de) && a > de ? { de, a } : null;
}

function descarrega(blob: Blob, nom: string) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(u), 10_000);
}

export function DialegExportacioEspecial({ onTanca, props }: { onTanca: () => void; props?: Record<string, unknown> }) {
  const { e, ed, projecte, rep, format, sequenciaActiva, avisa, dades, seleccio } = useEditor();
  const [tipus, setTipus] = useState<TipusEspecial>((props?.tipus as TipusEspecial) ?? "png");
  const bucle = useMemo(() => rangSeleccio(e, seleccio), [e, seleccio]);
  const [de, setDe] = useState(() => (bucle ? bucle.de : rep.t));
  const [a, setA] = useState(() => (bucle ? bucle.a : Math.min(rep.durada, rep.t + 3)));
  const [treballant, setTreballant] = useState(false);
  const durMax = tipus === "gif" ? 15 : 120;
  const exporta = async () => {
    setTreballant(true);
    try {
      if (dades.mode !== "api") throw new Error("No disponible en mode de demostració");
      if (tipus === "edl" || tipus === "fcpxml") {
        const r = await fetch(`/api/altaveu/projectes/${encodeURIComponent(projecte.id)}/intercanvi?format=${tipus}&mida=${encodeURIComponent(format)}${sequenciaActiva !== "principal" ? `&sequencia=${encodeURIComponent(sequenciaActiva)}` : ""}`);
        if (!r.ok) throw new Error("No s'ha pogut generar el fitxer");
        await ed.desaAra().catch(() => null);
        descarrega(await r.blob(), `${(ed.titol || "projecte").replace(/[^\w-]+/g, "-")}.${tipus}`);
      } else {
        await ed.desaAra();
        const r = await fetch(`/api/altaveu/projectes/${encodeURIComponent(projecte.id)}/fotograma`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tipus, format, de, ...(tipus === "png" ? {} : { a }), ...(sequenciaActiva !== "principal" ? { sequenciaId: sequenciaActiva } : {}) }),
        });
        if (!r.ok) {
          const err = (await r.json().catch(() => null)) as { error?: string } | null;
          throw new Error(err?.error ?? "No s'ha pogut exportar");
        }
        descarrega(await r.blob(), `${(ed.titol || "altaveu").replace(/[^\w-]+/g, "-")}-${Math.round(de)}s.${tipus === "mp4-mut" ? "mp4" : tipus}`);
      }
      avisa("Fitxer descarregat");
    } catch (err) {
      avisa(err instanceof Error ? err.message : "No s'ha pogut exportar", "error");
    } finally {
      setTreballant(false);
    }
  };
  const tram = tipus === "gif" || tipus === "mp4-mut";
  return (
    <Dialeg
      titol="Exportacions especials"
      onTanca={onTanca}
      ample="w-[480px]"
      peu={
        <>
          <BotoText onClick={onTanca}>Tanca</BotoText>
          <BotoPrimari onClick={exporta} disabled={treballant || (tram && (a <= de || a - de > durMax))}>
            {treballant ? "Preparant…" : "Descarrega"}
          </BotoPrimari>
        </>
      }
    >
      <div className="p-12 space-y-12 text-[12px]">
        <Segmentat
          label="Tipus"
          valor={tipus}
          onChange={setTipus}
          opcions={[
            { id: "png", nom: "PNG", title: "Fotograma a resolució completa" },
            { id: "gif", nom: "GIF", title: "GIF animat amb paleta optimitzada (≤ 15 s)" },
            { id: "mp4-mut", nom: "Clip mut", title: "MP4 sense àudio (≤ 120 s)" },
            { id: "edl", nom: "EDL", title: "CMX3600 per a Premiere, Resolve, Avid…" },
            { id: "fcpxml", nom: "FCPXML", title: "Final Cut Pro / DaVinci Resolve" },
          ]}
        />
        {(tipus === "png" || tram) && (
          <div className="flex items-center gap-8">
            <label className="flex items-center gap-4">
              {tipus === "png" ? "Instant" : "De"}
              <input type="number" step={0.1} min={0} value={de.toFixed(2)} onChange={(ev) => setDe(Math.max(0, Number(ev.target.value) || 0))} onKeyDown={(ev) => ev.stopPropagation()} className={`w-[80px] h-24 px-4 rounded-[3px] bg-studio-0 border border-studio-line-strong text-studio-text ${FOCUS}`} />
            </label>
            {tram && (
              <label className="flex items-center gap-4">
                a
                <input type="number" step={0.1} min={0} value={a.toFixed(2)} onChange={(ev) => setA(Math.max(0, Number(ev.target.value) || 0))} onKeyDown={(ev) => ev.stopPropagation()} className={`w-[80px] h-24 px-4 rounded-[3px] bg-studio-0 border border-studio-line-strong text-studio-text ${FOCUS}`} />
              </label>
            )}
            <BotoText onClick={() => (tipus === "png" ? setDe(rep.t) : bucle ? (setDe(bucle.de), setA(bucle.a)) : setDe(rep.t))}>{tipus === "png" ? "Capçal" : bucle ? "Selecció" : "Des del capçal"}</BotoText>
          </div>
        )}
        {tram && a - de > durMax && <p className="text-danger text-[11px]">Màxim {durMax} s.</p>}
        <p className="text-[11px] text-studio-text-3">
          {tipus === "png" && "Es renderitza amb el mateix motor que l'exportació, a la mida completa del format."}
          {tipus === "gif" && "480 px d'amplada, 12 fps, paleta de 192 colors calculada per al tram (stats_mode=diff) i tramat de Bayer."}
          {tipus === "mp4-mut" && "Vídeo H.264 sense pista d'àudio (per a xarxes que hi posen música pròpia o per a presentacions)."}
          {tipus === "edl" && "Pista principal (talls, encadenats i velocitat) i pistes d'àudio. Els mitjans s'hi referencien pel nom de fitxer."}
          {tipus === "fcpxml" && "Història principal amb transicions, superposicions en carrils, àudio i marcadors/capítols. Cal tenir els mitjans descarregats."}
        </p>
      </div>
    </Dialeg>
  );
}
