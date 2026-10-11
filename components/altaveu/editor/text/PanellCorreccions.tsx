"use client";

/**
 * A4 · Panell «Correccions» de l'inspector: corregir el text dels subtítols
 * (es desa a l'edició i es registra com a correcció de la transcripció) i
 * proposar-les al ple, on les revisa qui té permís d'edició de plens.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { corregeixLinia, marcaCorreccions, treuCorreccio } from "@/lib/altaveu/accions";
import type { CorreccioResum } from "@/lib/altaveu/api";
import { trobaClip, type CorreccioTranscripcio } from "@/lib/altaveu/edicio";
import { correccionsPerProposar } from "@/lib/altaveu/text/correccions";
import { useEditor } from "../EditorContext";
import { formatOrigen, formatTC } from "../format";
import type { SeleccioInspector } from "../registre/tipus";
import { BotoIcona, BotoText, FOCUS, Seccio } from "../ui";

const ESTATS: Record<CorreccioTranscripcio["estat"], string> = { local: "Local", proposada: "Proposada", acceptada: "Acceptada", rebutjada: "Rebutjada" };
const ES_PLE = ["PLE_MUNICIPAL", "PLE_PARLAMENT"];

export function PanellCorreccions({ sel }: { sel: SeleccioInspector }) {
  const { e, ed, rep, editable, recursos, projecte, dades, avisa } = useEditor();
  const [enviant, setEnviant] = useState(false);
  const clipId = sel.clip?.id ?? null;
  const linies = useMemo(() => e.subtitols.linies.filter((l) => (clipId ? l.clipId === clipId : !!l.clipId)).slice(0, 400), [e.subtitols.linies, clipId]);
  const correccions = useMemo(() => e.correccions ?? [], [e.correccions]);
  const perProposar = useMemo(() => {
    const m = correccionsPerProposar(e);
    Array.from(m.keys()).forEach((rid) => {
      if (!ES_PLE.includes(recursos.get(rid)?.origenTipus ?? "")) m.delete(rid);
    });
    return m;
  }, [e, recursos]);
  const nProposar = Array.from(perProposar.values()).reduce((s, x) => s + x.length, 0);

  // Estat de les propostes ja enviades (una vegada per sessió)
  const consultat = useRef(false);
  useEffect(() => {
    if (consultat.current || dades.mode === "mock") return;
    const pendents = Array.from(new Set(correccions.filter((c) => c.estat === "proposada" && c.propostaId).map((c) => c.recursId)));
    if (!pendents.length) return;
    consultat.current = true;
    void Promise.all(
      pendents.map((rid) =>
        fetch(`/api/altaveu/recursos/${encodeURIComponent(rid)}/correccions?projecte=${encodeURIComponent(projecte.id)}`)
          .then((r) => (r.ok ? (r.json() as Promise<{ propostes: CorreccioResum[] }>) : { propostes: [] }))
          .catch(() => ({ propostes: [] as CorreccioResum[] })),
      ),
    ).then((rs) => {
      const revisades = rs.flatMap((r) => r.propostes).filter((p) => p.estat !== "PROPOSADA");
      if (!revisades.length || !editable) return;
      ed.canvia("Estat de les correccions", (x) => {
        let y = x;
        for (const p of revisades) {
          const ids = (y.correccions ?? []).filter((c) => c.propostaId === p.id && c.estat === "proposada").map((c) => c.id);
          if (ids.length) y = marcaCorreccions(y, ids, p.estat === "ACCEPTADA" ? "acceptada" : "rebutjada");
        }
        return y;
      });
    });
  }, [correccions, dades.mode, projecte.id, ed, editable]);

  const proposa = async () => {
    setEnviant(true);
    try {
      for (const [rid, llista] of Array.from(perProposar.entries())) {
        const r = await fetch(`/api/altaveu/recursos/${encodeURIComponent(rid)}/correccions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projecteId: projecte.id, correccions: llista }) });
        const d = (await r.json().catch(() => null)) as { proposta?: CorreccioResum; error?: string } | null;
        if (!r.ok || !d?.proposta) throw new Error(d?.error ?? `Error ${r.status}`);
        const ids = llista.map((c) => c.id);
        const pid = d.proposta.id;
        ed.canvia("Proposa les correccions", (x) => marcaCorreccions(x, ids, "proposada", pid));
      }
      avisa("Correccions proposades");
    } catch (err) {
      avisa((err as Error).message || "No s'han pogut proposar", "error");
    } finally {
      setEnviant(false);
    }
  };

  const ambCorreccio = new Set(correccions.map((c) => `${c.recursId}:${c.inici.toFixed(2)}`));
  const recursDeLinia = (clipIdL: string | null | undefined) => {
    const c = clipIdL ? trobaClip(e, clipIdL)?.clip : null;
    return c && (c.tipus === "video" || c.tipus === "audio") ? c.recursId : null;
  };

  return (
    <>
      <Seccio titol={`Línies (${linies.length})`}>
        {!linies.length && <p className="text-[11px] text-studio-text-3 py-4">Cap línia lligada a un clip.</p>}
        <ol className="-mx-10">
          {linies.map((l) => {
            const rid = recursDeLinia(l.clipId);
            const marcada = rid && ambCorreccio.has(`${rid}:${l.inici.toFixed(2)}`);
            return (
              <li key={l.id} className="grid grid-cols-[52px_minmax(0,1fr)] gap-x-6 px-10 py-3">
                <button type="button" onClick={() => rep.seek(Math.max(0, l.inici))} title={formatOrigen(l.inici)} className={`self-start pt-4 text-left font-mono text-[11px] ${marcada ? "text-accent" : "text-studio-text-3"} hover:text-studio-text ${FOCUS}`}>
                  {formatOrigen(l.inici)}
                </button>
                <input
                  aria-label={`Línia a ${formatOrigen(l.inici)}`}
                  defaultValue={l.text.replace(/\n/g, " / ")}
                  key={l.text}
                  disabled={!editable}
                  onKeyDown={(ev) => {
                    ev.stopPropagation();
                    if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
                  }}
                  onBlur={(ev) => {
                    const nou = ev.target.value.replace(/\s*\/\s*/g, "\n").trim();
                    if (nou && nou !== l.text) ed.canvia("Corregeix el subtítol", (x) => corregeixLinia(x, l.id, nou));
                  }}
                  className={`h-24 px-4 text-[12px] bg-transparent text-studio-text border border-transparent hover:border-studio-line-strong focus:border-studio-line-strong focus:bg-studio-3 rounded-[4px] ${FOCUS}`}
                />
              </li>
            );
          })}
        </ol>
      </Seccio>
      <Seccio
        titol={`Correccions (${correccions.length})`}
        accio={
          nProposar > 0 && editable ? (
            <BotoText onClick={() => void proposa()} disabled={enviant}>
              {enviant ? "Enviant…" : `Proposa al ple (${nProposar})`}
            </BotoText>
          ) : undefined
        }
      >
        {!correccions.length && <p className="text-[11px] text-studio-text-3 py-4">Cap correcció.</p>}
        <ul className="-mx-10">
          {correccions.map((k) => (
            <li key={k.id} className="px-10 py-4 flex items-start gap-6">
              <div className="flex-1 min-w-0 text-[12px]">
                <p className="text-studio-text-3 line-through truncate" title={k.original}>
                  {k.original}
                </p>
                <p className="text-studio-text truncate" title={k.corregit}>
                  {k.corregit}
                </p>
                <p className="font-mono text-[10px] text-studio-text-3">
                  {formatTC(k.inici)} · {ESTATS[k.estat]}
                </p>
              </div>
              {k.estat === "local" && editable && <BotoIcona icona={X} label="Descarta la correcció" onClick={() => ed.canvia("Descarta la correcció", (x) => treuCorreccio(x, k.id))} />}
            </li>
          ))}
        </ul>
      </Seccio>
    </>
  );
}
