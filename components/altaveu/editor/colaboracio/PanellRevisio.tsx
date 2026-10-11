"use client";

/**
 * G2 · Panell «Revisió» de l'inspector (sense selecció): estat d'aprovació,
 * enviar a revisió a persones concretes, aprovar o demanar canvis amb
 * comentari, historial i (qui pot aprovar) l'opció de l'àmbit «cal aprovació
 * abans d'exportar». El servidor torna a comprovar cada acció.
 */

import { useState } from "react";
import type { AccioAprovacio } from "@/lib/altaveu/api-v3";
import { ETIQUETA_ACCIO, ETIQUETA_ESTAT } from "@/lib/altaveu/colaboracio/regles";
import { useEditor } from "../EditorContext";
import { FOCUS, Interruptor } from "../ui";
import { useAccioAprovacio, useAprovacio, useCandidatsMencio, useConfiguracio, useDesaConfiguracio } from "./api";

export function PanellRevisio() {
  const c = useEditor();
  const api = c.dades.mode === "api";
  const q = useAprovacio(c.projecte.id, api);
  const accio = useAccioAprovacio(c.projecte.id);
  const espai = c.projecte.ambit?.slug ?? null;
  const config = useConfiguracio(espai, api);
  const desaConfig = useDesaConfiguracio(espai);
  const [comentari, setComentari] = useState("");
  const [revisors, setRevisors] = useState<Array<{ id: string; name: string }>>([]);
  const [cerca, setCerca] = useState("");
  const cand = useCandidatsMencio(c.projecte.id, cerca, api && cerca.length > 0, true);

  if (!api) return <p className="p-12 text-[12px] text-studio-text-3">La revisió només funciona amb el projecte desat al servidor.</p>;
  if (q.isLoading) return <p className="p-12 text-[12px] text-studio-text-3">Carregant…</p>;
  if (q.isError || !q.data) return <p role="alert" className="p-12 text-[12px] text-danger">No s&apos;ha pogut carregar l&apos;estat de revisió.</p>;
  const a = q.data;
  const editar = c.editable;

  const fes = async (x: AccioAprovacio) => {
    if (x === "DEMANA_CANVIS" && !comentari.trim()) {
      c.avisa("Explica quins canvis cal fer", "error");
      return;
    }
    try {
      const revisio = editar && (x === "ENVIA" || x === "RETIRA") ? await c.ed.desaAra() : c.ed.revisio();
      await accio.mutateAsync({ accio: x, comentari: comentari.trim() || undefined, revisio, revisors: x === "ENVIA" ? revisors.map((r) => r.id) : undefined });
      setComentari("");
      setRevisors([]);
      c.avisa(ETIQUETA_ACCIO[x]);
    } catch (e) {
      c.avisa(e instanceof Error ? e.message : "No s'ha pogut fer l'acció", "error");
    }
  };

  const accions: Array<{ id: AccioAprovacio; nom: string; primari?: boolean }> = [];
  if ((a.estat === "ESBORRANY" || a.estat === "CANVIS_DEMANATS") && editar) accions.push({ id: "ENVIA", nom: "Envia a revisió", primari: true });
  if (a.estat === "EN_REVISIO" && a.potAprovar) accions.push({ id: "APROVA", nom: "Aprova", primari: true }, { id: "DEMANA_CANVIS", nom: "Demana canvis" });
  if (a.estat === "EN_REVISIO" && editar) accions.push({ id: "RETIRA", nom: "Retira" });
  if (a.estat === "APROVAT" && (editar || a.potAprovar)) accions.push({ id: "REOBRE", nom: "Reobre" });

  const canvisDesDaprovacio = a.estat === "APROVAT" && a.aprovatRevisio != null && a.aprovatRevisio !== c.ed.revisio();

  return (
    <div className="p-10 space-y-12 text-[12px]">
      <div className="space-y-2">
        <p className="text-studio-text font-medium">{ETIQUETA_ESTAT[a.estat] ?? a.estat}</p>
        {a.estat === "APROVAT" && a.aprovatAt && (
          <p className="text-studio-text-2">
            per {a.aprovatPer?.name || "—"} · {new Date(a.aprovatAt).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" })}
          </p>
        )}
        {canvisDesDaprovacio && (
          <p className="flex items-center gap-6 text-studio-text-2">
            <span className="w-6 h-6 rounded-full bg-warn shrink-0" aria-hidden />
            Hi ha canvis posteriors a l&apos;aprovació
          </p>
        )}
        {a.exigida && a.estat !== "APROVAT" && <p className="text-studio-text-3">Cal aprovació per exportar.</p>}
      </div>

      {accions.length > 0 && (
        <div className="space-y-6">
          {accions.some((x) => x.id === "ENVIA") && (
            <div className="space-y-4">
              <label className="block text-[11px] text-studio-text-2" htmlFor="p7-revisors">
                Revisors
              </label>
              {revisors.length > 0 && (
                <ul className="flex flex-wrap gap-4">
                  {revisors.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => setRevisors((l) => l.filter((x) => x.id !== r.id))} title="Treu" className={`h-24 px-6 rounded-[4px] bg-studio-3 text-studio-text hover:bg-studio-4 ${FOCUS}`}>
                        {r.name} ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <input
                id="p7-revisors"
                value={cerca}
                onChange={(e) => setCerca(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Cerca qui pot aprovar"
                className={`w-full h-24 px-6 rounded-[4px] bg-studio-3 border border-studio-line-strong text-studio-text placeholder:text-studio-mute ${FOCUS}`}
              />
              {cerca && (cand.data ?? []).length > 0 && (
                <ul className="rounded-[4px] border border-studio-line-strong bg-studio-3 py-2">
                  {(cand.data ?? [])
                    .filter((u) => !revisors.some((r) => r.id === u.id))
                    .map((u) => (
                      <li key={u.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setRevisors((l) => [...l, u]);
                            setCerca("");
                          }}
                          className="w-full h-24 px-6 text-left text-studio-text-2 hover:bg-studio-4"
                        >
                          {u.name}
                        </button>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
          <textarea
            value={comentari}
            onChange={(e) => setComentari(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            rows={2}
            maxLength={2000}
            placeholder="Comentari (obligatori per demanar canvis)"
            aria-label="Comentari de la revisió"
            className={`w-full px-6 py-4 rounded-[4px] bg-studio-3 border border-studio-line-strong text-studio-text placeholder:text-studio-mute ${FOCUS}`}
          />
          <div className="flex flex-wrap gap-6">
            {accions.map((x) => (
              <button
                key={x.id}
                type="button"
                disabled={accio.isPending}
                onClick={() => void fes(x.id)}
                className={`h-24 px-8 rounded-[4px] text-[12px] disabled:opacity-40 ${x.primari ? "bg-accent-fill hover:bg-accent-fill-hover text-white font-medium" : "bg-studio-3 hover:bg-studio-4 text-studio-text"} ${FOCUS}`}
              >
                {x.nom}
              </button>
            ))}
          </div>
        </div>
      )}

      {config.data?.editable && (
        <div className="flex items-center gap-8 pt-6 border-t border-studio-line">
          <span className="flex-1 text-studio-text-2">Exigeix aprovació abans d&apos;exportar{espai ? ` (${c.projecte.ambit?.nom})` : ""}</span>
          <Interruptor actiu={config.data.exigirAprovacio} label="Exigeix aprovació abans d'exportar" disabled={desaConfig.isPending} onChange={(v) => desaConfig.mutate(v)} />
        </div>
      )}

      {a.historial.length > 0 && (
        <div className="space-y-4 pt-6 border-t border-studio-line">
          <p className="text-[12px] font-semibold text-studio-text">Historial</p>
          <ol className="space-y-6">
            {a.historial.map((h) => (
              <li key={h.id} className="space-y-1">
                <p className="text-studio-text-2">
                  <span className="text-studio-text">{h.autor?.name || "—"}</span> · {ETIQUETA_ACCIO[h.accio] ?? h.accio}
                </p>
                <p className="font-mono tabular-nums text-[11px] text-studio-text-3">
                  {new Date(h.createdAt).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" })} · rev. {h.revisio}
                </p>
                {h.comentari && <p className="text-studio-text-2 whitespace-pre-wrap">{h.comentari}</p>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
