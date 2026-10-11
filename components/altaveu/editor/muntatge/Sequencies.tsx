"use client";

/**
 * Diverses LÍNIES DE TEMPS per projecte (C10) i seqüències niades (C4):
 *   - pestanya esquerra «Seqüències»: crear, duplicar, reanomenar, eliminar,
 *     obrir (editar en pestanya) i exportar qualsevol seqüència; niar la
 *     selecció;
 *   - fila superior de la línia de temps amb les pestanyes de les seqüències;
 *   - diàleg d'exportació d'una seqüència (VideoExport.sequenciaId).
 */

import { useState } from "react";
import { Copy, Download, FolderInput, Layers, Plus, Trash2 } from "lucide-react";
import { PRESETS_EXPORT, PRESET_EXPORT_IDS, type PresetExportId } from "@/lib/altaveu/cataleg";
import { creaSequencia, duplicaSequencia, eliminaSequencia, renomenaSequencia, usosSequencia } from "@/lib/altaveu/accions/sequencies";
import type { CrearExportacionsInput, SortidaExport } from "@/lib/altaveu/api";
import type { FormatClip } from "@/lib/altaveu/base";
import { SEQUENCIA_PRINCIPAL, duradaSequencia, type Edicio } from "@/lib/altaveu/edicio";
import { duradaProjecte } from "@/lib/altaveu/temps";
import { useEditor } from "../EditorContext";
import { formatTC } from "../format";
import type { CtxFilaTimeline, DialegReg, FilaTimeline, PestanyaEsquerra } from "../registre/tipus";
import { Avis, BotoIcona, BotoPrimari, BotoText, CampText, CapcaleraPanell, FOCUS } from "../ui";
import { niaSeleccionats, obreSequencia } from "./accions";

interface FilaSeq {
  id: string;
  nom: string;
  tipus: "principal" | "linia" | "niada" | "multicam";
  durada: number;
}

function llistaSequencies(e: Edicio): FilaSeq[] {
  const out: FilaSeq[] = [{ id: SEQUENCIA_PRINCIPAL, nom: e.nomPrincipal || "Principal", tipus: "principal", durada: duradaProjecte(e) }];
  for (const q of e.sequencies ?? []) {
    let d = 0;
    try {
      d = duradaSequencia(e, q.id);
    } catch {
      d = 0;
    }
    out.push({ id: q.id, nom: q.nom, tipus: q.tipus, durada: d });
  }
  return out;
}

const NOM_TIPUS: Record<FilaSeq["tipus"], string> = { principal: "principal", linia: "línia", niada: "niada", multicam: "multicàmera" };

/** Les seqüències viuen a l'arrel; des d'una vista, la lent de l'editor les conserva (desaVistaAmbSequencies) */
function useCanviaSencera() {
  const c = useEditor();
  return (etiqueta: string, fn: (e: Edicio) => Edicio) => c.ed.canvia(etiqueta, fn);
}

function PestanyaSequencies() {
  const c = useEditor();
  const canvia = useCanviaSencera();
  const [editant, setEditant] = useState<string | null>(null);
  const full = c.edicioCompleta;
  const files = llistaSequencies(full);
  return (
    <div className="flex flex-col min-h-0 h-full">
      <CapcaleraPanell titol="Seqüències">
        <BotoIcona
          icona={Plus}
          label="Nova seqüència"
          disabled={!c.editable}
          onClick={() => {
            let id: string | null = null;
            canvia("Nova seqüència", (x) => {
              const r = creaSequencia(x, { format: c.format });
              id = r.id;
              return r.e;
            });
            if (id) obreSequencia(c, id);
          }}
        />
        <BotoIcona icona={Layers} label="Nia la selecció" disabled={!c.editable || !c.seleccio.length} onClick={() => niaSeleccionats(c)} />
      </CapcaleraPanell>
      <ul className="flex-1 overflow-y-auto py-4" aria-label="Seqüències del projecte">
        {files.map((q) => {
          const activa = c.sequenciaActiva === q.id;
          const usos = q.id === SEQUENCIA_PRINCIPAL ? [] : usosSequencia(full, q.id);
          return (
            <li key={q.id} className={`group px-10 h-32 flex items-center gap-6 ${activa ? "bg-studio-3" : "hover:bg-studio-2"}`}>
              {editant === q.id ? (
                <CampText
                  label="Nom de la seqüència"
                  valor={q.nom}
                  onChange={(v) => canvia("Reanomena la seqüència", (x) => renomenaSequencia(x, q.id, v.slice(0, 120)))}
                  className="flex-1"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => obreSequencia(c, q.id)}
                  onDoubleClick={() => c.editable && setEditant(q.id)}
                  aria-current={activa ? "true" : undefined}
                  title="Obre (doble clic: reanomena)"
                  className={`flex-1 min-w-0 text-left text-[12px] truncate ${activa ? "text-studio-text font-medium" : "text-studio-text-2"} ${FOCUS}`}
                >
                  {q.nom}
                </button>
              )}
              <span className="text-[10px] text-studio-text-3 shrink-0">{NOM_TIPUS[q.tipus]}</span>
              <span className="font-mono text-[10px] text-studio-text-3 w-[40px] text-right shrink-0">{formatTC(q.durada, 0)}</span>
              <span className="flex items-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                {editant === q.id ? (
                  <BotoText onClick={() => setEditant(null)}>Fet</BotoText>
                ) : (
                  <>
                    {q.id !== SEQUENCIA_PRINCIPAL && (
                      <BotoIcona
                        icona={Copy}
                        label="Duplica"
                        disabled={!c.editable}
                        onClick={() => {
                          let id: string | null = null;
                          canvia("Duplica la seqüència", (x) => {
                            const r = duplicaSequencia(x, q.id);
                            id = r.id;
                            return r.e;
                          });
                          if (!id) c.avisa("No s'ha pogut duplicar", "error");
                        }}
                      />
                    )}
                    <BotoIcona icona={Download} label="Exporta aquesta seqüència" onClick={() => c.dialegs.obre("p3.exporta-sequencia", { sequenciaId: q.id })} />
                    {q.id !== SEQUENCIA_PRINCIPAL && (
                      <BotoIcona
                        icona={Trash2}
                        label={usos.length ? "En ús: no es pot eliminar" : "Elimina"}
                        disabled={!c.editable || usos.length > 0}
                        onClick={() => {
                          if (activa) c.setSequenciaActiva(SEQUENCIA_PRINCIPAL);
                          canvia("Elimina la seqüència", (x) => eliminaSequencia(x, q.id));
                        }}
                      />
                    )}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="px-10 py-8 border-t border-studio-line space-y-4">
        <p className="text-[11px] text-studio-text-3">Doble clic per reanomenar. «Nia la selecció» converteix els clips seleccionats en una seqüència niada que es pot editar a part.</p>
      </div>
    </div>
  );
}

export const PESTANYA_SEQUENCIES: PestanyaEsquerra = {
  id: "p3.sequencies",
  nom: "Seqüències",
  ordre: 70,
  Component: PestanyaSequencies,
};

// ─── Pestanyes sobre la línia de temps ────────────────────────────────────────

function FilaPestanyes(_: CtxFilaTimeline) {
  const c = useEditor();
  const files = llistaSequencies(c.edicioCompleta);
  return (
    <div role="tablist" aria-label="Línies de temps" className="sticky left-0 h-full flex items-end gap-1 px-8 bg-studio-1 border-b border-studio-line overflow-x-auto">
      {files.map((q) => {
        const activa = c.sequenciaActiva === q.id;
        return (
          <button
            key={q.id}
            role="tab"
            type="button"
            aria-selected={activa}
            onClick={() => obreSequencia(c, q.id)}
            className={`h-20 px-8 inline-flex items-center gap-4 rounded-t-[4px] text-[11px] whitespace-nowrap ${FOCUS} ${activa ? "bg-studio-3 text-studio-text border-b border-accent" : "text-studio-text-3 hover:text-studio-text"}`}
          >
            {q.tipus === "niada" && <FolderInput size={10} aria-hidden />}
            {q.nom}
          </button>
        );
      })}
    </div>
  );
}

export const FILA_PESTANYES_SEQUENCIA: FilaTimeline = {
  id: "p3.pestanyes-sequencia",
  nom: "Seqüències",
  alcada: 24,
  posicio: "dalt",
  ordre: 5,
  visible: (c) => (c.edicioCompleta.sequencies?.length ?? 0) > 0,
  Component: FilaPestanyes,
};

// ─── Diàleg: exporta una seqüència ────────────────────────────────────────────

function DialegExportaSequencia({ onTanca, props }: { onTanca: () => void; props?: Record<string, unknown> }) {
  const c = useEditor();
  const id = typeof props?.sequenciaId === "string" ? props.sequenciaId : SEQUENCIA_PRINCIPAL;
  const nom = llistaSequencies(c.edicioCompleta).find((q) => q.id === id)?.nom ?? "Seqüència";
  const [preset, setPreset] = useState<PresetExportId>("web");
  const [format, setFormat] = useState<FormatClip>(c.format);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exporta = async () => {
    setEnviant(true);
    setError(null);
    try {
      const revisio = await c.ed.desaAra();
      const sortides: SortidaExport[] = [{ format, preset } as SortidaExport];
      const input = { revisio, sortides, ...(id !== SEQUENCIA_PRINCIPAL ? { sequenciaId: id } : {}) } as CrearExportacionsInput;
      await c.dades.exporta(c.projecte.id, input);
      c.avisa(`S'exporta «${nom}» (${format})`);
      onTanca();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut exportar");
    } finally {
      setEnviant(false);
    }
  };
  const p = PRESETS_EXPORT[preset];
  return (
    <div role="dialog" aria-modal="true" aria-label={`Exporta ${nom}`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onTanca}>
      <div className="w-[360px] bg-studio-2 border border-studio-line rounded-[6px] shadow-xl" onClick={(ev) => ev.stopPropagation()}>
        <CapcaleraPanell titol={`Exporta «${nom}»`} />
        <div className="p-12 space-y-8">
          <label className="block text-[11px] text-studio-text-2">
            Destí
            <select value={preset} onChange={(ev) => setPreset(ev.target.value as PresetExportId)} className={`mt-2 w-full h-24 bg-studio-3 border border-studio-line-strong rounded-[4px] text-[12px] text-studio-text ${FOCUS}`}>
              {PRESET_EXPORT_IDS.map((x) => (
                <option key={x} value={x}>
                  {PRESETS_EXPORT[x].nom}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-[11px] text-studio-text-2">
            Format
            <select value={format} onChange={(ev) => setFormat(ev.target.value as FormatClip)} className={`mt-2 w-full h-24 bg-studio-3 border border-studio-line-strong rounded-[4px] text-[12px] text-studio-text ${FOCUS}`}>
              {(["9:16", "1:1", "4:5", "16:9"] as FormatClip[]).map((f) => (
                <option key={f} value={f} disabled={!p.formatsAdmesos.includes(f) && preset !== "web"}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          {error && <Avis error>{error}</Avis>}
          <div className="flex justify-end gap-6">
            <BotoText onClick={onTanca}>Cancel·la</BotoText>
            <BotoPrimari onClick={exporta} disabled={enviant}>
              {enviant ? "Enviant…" : "Exporta"}
            </BotoPrimari>
          </div>
        </div>
      </div>
    </div>
  );
}

export const DIALEG_EXPORTA_SEQUENCIA: DialegReg = { id: "p3.exporta-sequencia", Component: DialegExportaSequencia };
