"use client";

/**
 * Altaveu v3 (F3, P6) — HISTORIAL DE VERSIONS.
 *   - Desat automàtic periòdic (VersionsAuto: cada 10 min si la revisió desada
 *     ha canviat; el servidor en fa com a màxim una per revisió);
 *   - versió manual amb nom;
 *   - comparar una versió amb l'edició actual (resum de diferències:
 *     lib/altaveu/accions/flux.ts) i amb la clau de render (si el vídeo exportat canviaria);
 *   - restaurar: es fa en local (es pot desfer) i abans es desa una versió
 *     automàtica de l'estat actual.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { VersioDetall, VersioResum } from "@/lib/altaveu/api";
import { diferenciesEdicio, textDiferencies } from "@/lib/altaveu/accions/flux";
import { clauRender, normalitzaEdicio } from "@/lib/altaveu/edicio";
import { altaveuFetch } from "../../useAltaveu";
import { useEditor } from "../EditorContext";
import { BotoPrimari, BotoText, FOCUS } from "../ui";
import { Dialeg } from "./Dialeg";

export const INTERVAL_AUTO_MS = 10 * 60_000;

const url = (id: string, resta = "") => `/api/altaveu/projectes/${encodeURIComponent(id)}/versions${resta}`;

export async function desaVersio(projecteId: string, revisio: number, opcions: { nom?: string | null; automatica: boolean }): Promise<VersioResum | null> {
  const r = await altaveuFetch<{ versio: VersioResum | null }>(url(projecteId), { method: "POST", body: JSON.stringify({ ...opcions, revisio }) });
  return r.versio;
}

/** Desat automàtic de versions (capa invisible del visor: viu mentre l'editor és obert) */
export function VersionsAuto() {
  const { projecte, ed, dades, editable } = useEditor();
  const darrera = useRef<number | null>(null);
  useEffect(() => {
    if (!editable || dades.mode !== "api") return;
    const t = window.setInterval(() => {
      if (ed.estatDesat !== "desat") return;
      const rev = ed.revisio();
      if (darrera.current === rev) return;
      darrera.current = rev;
      desaVersio(projecte.id, rev, { automatica: true }).catch(() => undefined);
    }, INTERVAL_AUTO_MS);
    return () => window.clearInterval(t);
  }, [projecte.id, ed, dades.mode, editable]);
  return null;
}

function data(s: string): string {
  return new Date(s).toLocaleString("ca", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function DialegVersions({ onTanca }: { onTanca: () => void }) {
  const c = useEditor();
  const { projecte, ed, editable, avisa, edicioCompleta, format } = c;
  const [versions, setVersions] = useState<VersioResum[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [obert, setObert] = useState<VersioDetall | null>(null);
  const [treballant, setTreballant] = useState(false);

  const carrega = useCallback(async () => {
    try {
      const r = await altaveuFetch<{ versions: VersioResum[] }>(url(projecte.id));
      setVersions(r.versions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'han pogut carregar les versions");
    }
  }, [projecte.id]);
  useEffect(() => {
    void carrega();
  }, [carrega]);

  const desaManual = async () => {
    setTreballant(true);
    try {
      const rev = await ed.desaAra();
      await desaVersio(projecte.id, rev, { nom: nom.trim() || null, automatica: false });
      setNom("");
      avisa("Versió desada");
      await carrega();
    } catch (err) {
      avisa(err instanceof Error ? err.message : "No s'ha pogut desar la versió", "error");
    } finally {
      setTreballant(false);
    }
  };

  const obre = async (v: VersioResum) => {
    try {
      const r = await altaveuFetch<{ versio: VersioDetall }>(url(projecte.id, `/${encodeURIComponent(v.id)}`));
      setObert(r.versio);
    } catch {
      avisa("No s'ha pogut obrir la versió", "error");
    }
  };

  const restaura = async (v: VersioDetall) => {
    setTreballant(true);
    try {
      // Còpia de seguretat de l'estat actual (com a versió automàtica) i restauració local (es pot desfer)
      const rev = await ed.desaAra().catch(() => ed.revisio());
      await desaVersio(projecte.id, rev, { nom: "Abans de restaurar", automatica: false }).catch(() => null);
      ed.canvia(`Restaura «${v.nom ?? data(v.createdAt)}»`, () => normalitzaEdicio(v.edicio));
      avisa("Versió restaurada (Ctrl+Z per desfer)");
      onTanca();
    } finally {
      setTreballant(false);
    }
  };

  const elimina = async (v: VersioResum) => {
    await altaveuFetch(url(projecte.id, `/${encodeURIComponent(v.id)}`), { method: "DELETE" }).catch(() => null);
    setObert(null);
    await carrega();
  };

  const dif = obert ? diferenciesEdicio(obert.edicio, edicioCompleta) : null;
  const mateixVideo = obert ? clauRender(obert.edicio, format, {}) === clauRender(edicioCompleta, format, {}) : false;

  return (
    <Dialeg titol="Versions" onTanca={onTanca} ample="w-[640px]">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] min-h-[320px]">
        <div className="border-r border-studio-line p-12 space-y-8">
          {editable && (
            <div className="flex gap-6">
              <input value={nom} onChange={(ev) => setNom(ev.target.value)} onKeyDown={(ev) => ev.stopPropagation()} placeholder="Nom (opcional)" aria-label="Nom de la versió" className={`flex-1 min-w-0 h-28 px-8 rounded-[4px] bg-studio-0 border border-studio-line-strong text-[12px] text-studio-text ${FOCUS}`} />
              <BotoPrimari onClick={desaManual} disabled={treballant}>
                Desa
              </BotoPrimari>
            </div>
          )}
          {error && <p className="text-[12px] text-danger">{error}</p>}
          {!versions && !error && <p className="text-[12px] text-studio-text-3">Carregant…</p>}
          <ul className="space-y-2" aria-label="Versions desades">
            {versions?.map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => obre(v)} aria-pressed={obert?.id === v.id} className={`w-full px-8 py-4 rounded-[4px] text-left ${obert?.id === v.id ? "bg-studio-4" : "hover:bg-studio-3"} ${FOCUS}`}>
                  <span className="block text-[12px] text-studio-text truncate">{v.nom ?? (v.automatica ? "Desat automàtic" : "Versió")}</span>
                  <span className="block text-[10px] text-studio-text-3">
                    {data(v.createdAt)} · rev. {v.revisio}
                    {v.autor ? ` · ${v.autor.name}` : ""}
                  </span>
                </button>
              </li>
            ))}
            {versions && !versions.length && <li className="text-[12px] text-studio-text-3">Encara no hi ha cap versió. Se&apos;n desa una automàticament cada 10 minuts d&apos;edició.</li>}
          </ul>
        </div>
        <div className="p-12 space-y-8 text-[12px]">
          {!obert && <p className="text-studio-text-3">Tria una versió per comparar-la amb l&apos;edició actual.</p>}
          {obert && dif && (
            <>
              <h3 className="text-[13px] font-semibold text-studio-text">{obert.nom ?? data(obert.createdAt)}</h3>
              <p className="text-[11px] text-studio-text-3">{mateixVideo ? "El vídeo exportat seria idèntic." : "El vídeo exportat seria diferent."}</p>
              <ul className="space-y-3 text-studio-text-2" aria-label="Diferències amb l'edició actual">
                {textDiferencies(dif).map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
              {editable && (
                <div className="pt-6 flex gap-8">
                  <BotoPrimari onClick={() => restaura(obert)} disabled={treballant || dif.iguals}>
                    Restaura aquesta versió
                  </BotoPrimari>
                  <BotoText onClick={() => elimina(obert)}>Elimina</BotoText>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Dialeg>
  );
}
