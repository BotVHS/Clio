"use client";

/**
 * Altaveu v3 (F6, P6) — pestanya «Marcadors»: llista navegable (clic o Intro
 * hi porta el capçal), amb nom, color, tipus (nota, capítol…), nota llarga i
 * durada (marcador de rang). Afegeix al capçal; capítols per a YouTube.
 * Accions pures: lib/altaveu/accions/marcadors.ts.
 */

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { actualitzaMarcador, afegeixMarcador, eliminaMarcador, marcadorsOrdenats, textCapitols } from "@/lib/altaveu/accions/marcadors";
import type { Marcador } from "@/lib/altaveu/edicio";
import { formatTC } from "../format";
import { useEditor, useTemps } from "../EditorContext";
import { BotoIcona, BotoText, FOCUS } from "../ui";

export const COLORS_MARCADOR = ["#E2B93B", "#E05D5D", "#4C8BD9", "#5BB98B", "#A08BC9", "#E08A3C", "#B0B0B0"];
const TIPUS: Array<{ id: Marcador["tipus"]; nom: string }> = [
  { id: "nota", nom: "Nota" },
  { id: "capitol", nom: "Capítol" },
  { id: "pla", nom: "Pla" },
  { id: "ritme", nom: "Ritme" },
  { id: "avis", nom: "Avís" },
];

export function PestanyaMarcadors() {
  const { e, ed, rep, editable, avisa } = useEditor();
  const t = useTemps(rep, 8);
  const [obert, setObert] = useState<string | null>(null);
  const ms = marcadorsOrdenats(e);
  const actual = ms.filter((m) => m.t <= t + 1e-3).at(-1)?.id;
  const canvia = (id: string, canvi: Partial<Marcador>, clau?: string) => ed.canvia("Edita el marcador", (x) => actualitzaMarcador(x, id, canvi), clau ? `mk:${id}:${clau}` : undefined);
  const caps = textCapitols(e);
  return (
    <div className="p-10 space-y-8">
      <div className="flex items-center gap-6">
        <span className="flex-1 text-[11px] text-studio-text-3">
          {ms.length} {ms.length === 1 ? "marcador" : "marcadors"}
        </span>
        {editable && (
          <BotoText
            onClick={() => {
              let id = "";
              ed.canvia("Afegeix un marcador", (x) => {
                const r = afegeixMarcador(x, rep.t);
                id = r.id;
                return r.e;
              });
              setObert(id);
            }}
          >
            <Plus size={12} aria-hidden /> Al capçal
          </BotoText>
        )}
        {caps && (
          <BotoText
            title="Copia els capítols per a la descripció de YouTube"
            onClick={() => {
              void navigator.clipboard?.writeText(caps).then(() => avisa("Capítols copiats"));
            }}
          >
            Copia capítols
          </BotoText>
        )}
      </div>
      <ul className="space-y-2" aria-label="Marcadors">
        {ms.map((m) => (
          <li key={m.id} className={`rounded-[4px] ${actual === m.id ? "bg-studio-3" : ""}`}>
            <div className="flex items-center gap-6 h-28 px-4">
              <span className="w-8 h-8 rotate-45 shrink-0" style={{ background: m.color }} aria-hidden />
              <button type="button" onClick={() => rep.seek(m.t)} className={`font-mono text-[11px] text-studio-text-2 hover:text-studio-text ${FOCUS}`} title="Ves-hi">
                {formatTC(m.t, 1)}
              </button>
              <button type="button" onClick={() => setObert(obert === m.id ? null : m.id)} aria-expanded={obert === m.id} className={`flex-1 min-w-0 text-left text-[12px] text-studio-text truncate ${FOCUS}`}>
                {m.nom}
                {m.tipus !== "nota" && <span className="ml-6 text-[10px] text-studio-text-3">{TIPUS.find((x) => x.id === m.tipus)?.nom}</span>}
                {m.nota && <span className="block text-[10px] text-studio-text-3 truncate">{m.nota}</span>}
              </button>
              {editable && <BotoIcona icona={Trash2} label={`Elimina ${m.nom}`} onClick={() => ed.canvia("Elimina el marcador", (x) => eliminaMarcador(x, m.id))} />}
            </div>
            {obert === m.id && editable && (
              <div className="px-8 pb-8 pt-2 space-y-6 text-[11px]">
                <label className="block">
                  <span className="text-studio-text-2">Nom</span>
                  <input value={m.nom} onChange={(ev) => canvia(m.id, { nom: ev.target.value.slice(0, 120) }, "nom")} onKeyDown={(ev) => ev.stopPropagation()} className={`mt-2 w-full h-24 px-6 rounded-[3px] bg-studio-0 border border-studio-line-strong text-[12px] text-studio-text ${FOCUS}`} />
                </label>
                <label className="block">
                  <span className="text-studio-text-2">Nota</span>
                  <textarea value={m.nota ?? ""} rows={3} onChange={(ev) => canvia(m.id, { nota: ev.target.value.slice(0, 2000) || undefined }, "nota")} onKeyDown={(ev) => ev.stopPropagation()} className={`mt-2 w-full px-6 py-4 rounded-[3px] bg-studio-0 border border-studio-line-strong text-[12px] text-studio-text ${FOCUS}`} />
                </label>
                <div className="flex items-center gap-8">
                  <label className="flex items-center gap-4">
                    <span className="text-studio-text-2">Tipus</span>
                    <select value={m.tipus} onChange={(ev) => canvia(m.id, { tipus: ev.target.value as Marcador["tipus"] })} className={`h-24 px-4 rounded-[3px] bg-studio-0 border border-studio-line-strong text-studio-text ${FOCUS}`}>
                      {TIPUS.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nom}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-4">
                    <span className="text-studio-text-2">Durada (s)</span>
                    <input type="number" min={0} step={0.1} value={m.durada ?? 0} onChange={(ev) => canvia(m.id, { durada: Math.max(0, Number(ev.target.value) || 0) || undefined }, "durada")} onKeyDown={(ev) => ev.stopPropagation()} className={`w-[64px] h-24 px-4 rounded-[3px] bg-studio-0 border border-studio-line-strong text-studio-text ${FOCUS}`} />
                  </label>
                </div>
                <div className="flex gap-4" role="radiogroup" aria-label="Color">
                  {COLORS_MARCADOR.map((col) => (
                    <button key={col} type="button" role="radio" aria-checked={m.color === col} aria-label={`Color ${col}`} onClick={() => canvia(m.id, { color: col })} className={`w-20 h-20 rounded-full ${m.color === col ? "ring-2 ring-studio-text" : ""} ${FOCUS}`} style={{ background: col }} />
                  ))}
                </div>
                <BotoText onClick={() => canvia(m.id, { t: Math.round(rep.t * 1000) / 1000 })}>Mou al capçal</BotoText>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!ms.length && <p className="text-[12px] text-studio-text-3">Afegeix marcadors amb M o amb el botó. Els capítols s&apos;exporten a l&apos;MP4 i com a text per a YouTube.</p>}
    </div>
  );
}
