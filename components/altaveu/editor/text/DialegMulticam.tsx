"use client";

/**
 * C11 + D4 · Crear un clip multicàmera a partir de 2-4 angles (fins a 6):
 * tria els mitjans, sincronitza'ls per l'àudio (correlació de l'ona al
 * servidor) o ajusta els desfasaments a mà, i insereix el tram al capçal.
 * Si hi ha clips de vídeo seleccionats i alineats a la línia de temps, se'n
 * prenen els recursos i el desfasament.
 */

import { useMemo, useState } from "react";
import { anglesSincronitzats, creaMulticam } from "@/lib/altaveu/accions";
import type { SincronitzaResponse } from "@/lib/altaveu/api";
import { LIMITS_EDICIO_V3, trobaClip, type ClipVideo } from "@/lib/altaveu/edicio";
import { useEditor } from "../EditorContext";
import { formatDurada } from "../format";
import { BotoPrimari, BotoText, CampNumeric, FOCUS } from "../ui";
import { CLASSE_CAMP, DialegP1, aLaPrincipal } from "./ui-text";

interface Fila {
  recursId: string;
  nom: string;
  /** tRef = tRecurs + offset */
  offset: number;
  confianca: number | null;
}

export function DialegMulticam({ onTanca }: { onTanca: () => void }) {
  const c = useEditor();
  const { recursos, seleccio, e, ed, rep, limits, projecte, dades, selecciona, avisa, editable } = c;
  const videos = useMemo(() => Array.from(recursos.values()).filter((r) => r.tipus === "VIDEO"), [recursos]);

  // Prefill des de la selecció (clips de vídeo alineats a la línia de temps)
  const inicial = useMemo((): Fila[] => {
    const sel = seleccio.map((id) => trobaClip(e, id)?.clip).filter((x): x is ClipVideo => x?.tipus === "video" && !!x.recursId);
    const unics = sel.filter((x, i) => sel.findIndex((y) => y.recursId === x.recursId) === i).slice(0, LIMITS_EDICIO_V3.angles);
    if (unics.length < 2) return [];
    const ref = unics[0];
    const k = (x: ClipVideo) => x.entrada - x.inici * (x.velocitat || 1);
    return unics.map((x) => ({ recursId: x.recursId!, nom: recursos.get(x.recursId!)?.nom ?? "", offset: Math.round((k(ref) - k(x)) * 1000) / 1000, confianca: null }));
  }, [seleccio, e, recursos]);

  const [files, setFiles] = useState<Fila[]>(inicial);
  const [nom, setNom] = useState("Multicàmera");
  const [sincronitzant, setSincronitzant] = useState(false);

  const alterna = (id: string) =>
    setFiles((l) => (l.some((x) => x.recursId === id) ? l.filter((x) => x.recursId !== id) : l.length >= LIMITS_EDICIO_V3.angles ? l : [...l, { recursId: id, nom: recursos.get(id)?.nom ?? "", offset: 0, confianca: null }]));

  const sincronitza = async () => {
    if (files.length < 2) return;
    setSincronitzant(true);
    try {
      const r = await fetch(`/api/altaveu/recursos/sincronitza?projecte=${encodeURIComponent(projecte.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referenciaId: files[0].recursId, recursIds: files.slice(1).map((x) => x.recursId) }),
      });
      const d = (await r.json().catch(() => null)) as (SincronitzaResponse & { error?: string }) | null;
      if (!r.ok || !d?.resultats) throw new Error(d?.error ?? `Error ${r.status}`);
      setFiles((l) => l.map((x, i) => (i === 0 ? { ...x, offset: 0, confianca: 1 } : (() => {
        const y = d.resultats.find((z) => z.recursId === x.recursId);
        return y ? { ...x, offset: y.offset, confianca: y.confianca } : x;
      })())));
      if (d.resultats.some((y) => y.confianca < 0.35)) avisa("Sincronització poc fiable en algun angle", "error");
    } catch (err) {
      avisa((err as Error).message || "No s'ha pogut sincronitzar", "error");
    } finally {
      setSincronitzant(false);
    }
  };

  const crea = () => {
    const ref = files[0];
    const offsets = Object.fromEntries(files.map((x) => [x.recursId, x.offset]));
    const angles = anglesSincronitzats(files.map((x) => ({ recursId: x.recursId, nom: x.nom })), ref.recursId, offsets, 0);
    const r = creaMulticam(ed.edicio, { angles, nom: nom.trim() || "Multicàmera", limits, t: rep.t });
    if (!r.clipId) {
      avisa("Els angles no tenen material en comú", "error");
      return;
    }
    ed.canvia("Crea una multicàmera", () => r.e);
    selecciona([r.clipId]);
    onTanca();
  };

  return (
    <DialegP1
      titol="Multicàmera"
      ample="w-[560px]"
      onTanca={onTanca}
      peu={
        <>
          <input value={nom} onChange={(ev) => setNom(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} aria-label="Nom" className={`w-[160px] mr-auto ${CLASSE_CAMP} ${FOCUS}`} />
          <BotoText onClick={() => void sincronitza()} disabled={files.length < 2 || sincronitzant || dades.mode === "mock"}>
            {sincronitzant ? "Sincronitzant…" : "Sincronitza per l'àudio"}
          </BotoText>
          <BotoPrimari onClick={crea} disabled={files.length < 2 || !editable || !aLaPrincipal(c)}>
            Crea
          </BotoPrimari>
        </>
      }
    >
      {!videos.length && <p className="px-12 py-12 text-[12px] text-studio-text-3">El projecte no té vídeos.</p>}
      <ul className="py-4">
        {videos.map((r) => {
          const i = files.findIndex((x) => x.recursId === r.id);
          const f = files[i];
          return (
            <li key={r.id} className="h-36 px-12 flex items-center gap-8 hover:bg-studio-3">
              <button type="button" onClick={() => alterna(r.id)} aria-pressed={i >= 0} className={`w-20 h-20 shrink-0 rounded-[4px] border font-mono text-[11px] ${i >= 0 ? "border-accent text-accent" : "border-studio-line-strong text-studio-mute"} ${FOCUS}`}>
                {i >= 0 ? i + 1 : ""}
              </button>
              <span className="flex-1 min-w-0 text-[12px] text-studio-text truncate" title={r.nom}>
                {r.nom}
              </span>
              <span className="font-mono text-[10px] text-studio-text-3">{r.durada != null ? formatDurada(r.durada) : ""}</span>
              {f && i > 0 && (
                <>
                  {f.confianca != null && <span className={`font-mono text-[10px] ${f.confianca < 0.35 ? "text-warn" : "text-studio-text-3"}`}>{Math.round(f.confianca * 100)}%</span>}
                  <CampNumeric label="Desfasament" valor={f.offset} pas={0.04} decimals={2} unitat="s" ample="w-[88px]" onChange={(v) => setFiles((l) => l.map((x) => (x.recursId === r.id ? { ...x, offset: v, confianca: null } : x)))} />
                </>
              )}
              {f && i === 0 && <span className="w-[88px] text-right text-[11px] text-studio-text-3">Referència</span>}
            </li>
          );
        })}
      </ul>
    </DialegP1>
  );
}
